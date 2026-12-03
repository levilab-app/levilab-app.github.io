# LéviLab : service d'analyse IA sur Modal
#
#   Séparation des pistes (Demucs htdemucs) + temps (Beat This) + accords (lv-chordia) + paroles (Whisper turbo) sur carte graphique T4.
#   Le site envoie seulement l'identifiant du chant ; ce service télécharge l'audio depuis Supabase,
#   l'analyse, dépose les pistes « voix » et « musique » dans le stockage et écrit les paroles dans la base.
#   À la demande (/separer) : piano et guitare séparés (BS-RoFormer SW, serveur à part), rangés dans ia.detail.
#
#   Mise en ligne (depuis le dossier qui contient ce fichier) :
#       py -m modal deploy levilab_modal.py
#   Essai sur un fichier de ton PC, sans toucher à la base :
#       py -m modal run levilab_modal.py --fichier chant.mp3
#   Essai du piano et de la guitare sur un fichier du PC (≈ 1 centime) :
#       py -m modal run levilab_modal.py::essai_detail --fichier chant.mp3 --pistes dossier
#
#   Il faut d'abord créer dans Modal le secret « levilab-supabase » avec deux valeurs :
#       SUPABASE_URL          https://xxxx.supabase.co
#       SUPABASE_SERVICE_KEY  la clé secrète « service_role » (Supabase > Project Settings > API Keys)

import os
import pathlib
import re
import time

import modal

VERSION = "ia-1.6"
# créole haïtien : Omnilingual ASR de Meta (Apache 2.0), sur L4 car il lui faut ~17 Go de mémoire graphique.
# Mesuré le 02/12/2026 sur « Mèsi bokou » : 85 % de mots justes contre 48 % pour Whisper (notes/revue-sans-contraintes.md).
# Moteur créole (Omnilingual, carte L4, ≈ 6 centimes de plus par chant) : éteint le 03/12/2026 à la demande de Kensley,
# les paroles viennent d'abord d'internet ; en créole, Whisper (déjà chargé, presque gratuit) donne le calage.
# Mettre True pour le rallumer (rien d'autre à changer).
CREOLE_ACTIF = False
CREOLE_CARTE = "omniASR_LLM_7B_v2"  # 40 s au plus par morceau : on lui donne des phrases
CREOLE_URL = "https://dl.fbaipublicfiles.com/mms/omniASR-LLM-7B-v2.pt"
CREOLE_JETONS = "https://dl.fbaipublicfiles.com/mms/omniASR_tokenizer_written_v2.model"
L4_PAR_SECONDE = 0.000222  # tarif Modal d'une L4, en dollars par seconde
# piano et guitare : BS-RoFormer SW (6 pistes, nettement meilleur que htdemucs_6s, jugé « synthétique » par Kensley).
# Poids sans licence déclarée et d'origine floue : choix de Kensley le 02/12/2026 pour un usage personnel.
# À remplacer si l'appli devient publique ou commerciale. Serveur à part : l'analyse IA n'en dépend pas.
DETAIL_VERSION = "detail-2.0"
MODELE_DETAIL = "bs-roformer-sw"
# code MIT, version figée (lue le 02/12/2026) ; il vérifie l'empreinte sha256 des poids qu'il télécharge
BSR = "bs-roformer-infer @ git+https://github.com/openmirlab/bs-roformer-infer.git@e3ad851fb24333ae36ae4bfd5ec327dbbf764bea"
BSR_DIR = "/modeles/bsr"
T4_PAR_SECONDE = 0.000164  # tarif Modal d'une T4, en dollars par seconde
QUOTA_JOUR = int(os.environ.get("LEVILAB_QUOTA_JOUR", "30"))  # analyses par personne et par 24 h
QUOTA_JOUR_ADMIN = 150

app = modal.App("levilab")
secret = modal.Secret.from_name("levilab-supabase")


# version figée, lue et vérifiée le 01/12/2026 (code et poids sous licence MIT, comme Beat This)
LV_CHORDIA = "lv-chordia @ git+https://github.com/openmirlab/lv-chordia.git@d8ab9ac99bce081bb79065d717f96e2c3b2099c8"


def _telecharger_modeles():
    # Exécuté une seule fois, à la construction de l'image : les modèles sont ensuite déjà sur place.
    import librosa
    import numpy as np
    import whisper
    from beat_this.inference import load_model
    from demucs.pretrained import get_model
    from lv_chordia.chord_recognition import load_ensemble

    get_model("htdemucs")
    whisper.load_model("turbo", device="cpu", download_root="/modeles/whisper")
    load_model("final0", device="cpu")
    load_ensemble(False)
    # prépare le calcul des accords (sinon une vingtaine de secondes de plus au premier chant)
    _cqt(librosa, np, np.sin(np.arange(22050 * 5) / 20).astype(np.float32))


def _cqt(librosa, np, mono22):
    return abs(librosa.hybrid_cqt(mono22, sr=22050, bins_per_octave=36, fmin=librosa.note_to_hz("F#0"), n_bins=288, tuning=None, hop_length=512).T).astype(np.float32)


gpu_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "git")
    .pip_install(
        "torch==2.13.0",
        "torchaudio",
        "demucs==4.1.0",
        "openai-whisper==20250625",
        "beat-this==1.1.0",
        "tqdm",
        LV_CHORDIA,
        "httpx==0.27.2",
    )
    .env({"TORCH_HOME": "/modeles/torch", "NUMBA_CACHE_DIR": "/modeles/numba", "NUMBA_CPU_NAME": "generic"})
    .run_function(_telecharger_modeles)
    .add_local_python_source("grille")
)

def _telecharger_bsr():
    from bs_roformer import DEFAULT_MODEL, ensure_model_assets

    ensure_model_assets(DEFAULT_MODEL, models_dir=BSR_DIR)


detail_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "git")
    .pip_install("torch==2.13.0", BSR, "httpx==0.27.2")
    .run_function(_telecharger_bsr)
)

def _telecharger_creole():
    # le modèle (30 Go) est mis dans l'image : sinon 12 minutes de téléchargement à chaque démarrage
    import os

    from fairseq2.assets.download_manager import StandardAssetDownloadManager
    from fairseq2.utils.uri import Uri

    m = StandardAssetDownloadManager(pathlib.Path(os.environ["FAIRSEQ2_CACHE_DIR"]))
    m.download_model(Uri.maybe_parse(CREOLE_URL), CREOLE_CARTE, progress=False)
    m.download_tokenizer(Uri.maybe_parse(CREOLE_JETONS), "omniASR_tokenizer_written_v2", progress=False)


creole_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "libsndfile1")
    # fairseq2 0.6 exige torch 2.8 et numpy 1 ; torchaudio récent (CUDA 13) et pyarrow récent (numpy 2) plantent
    .pip_install("torch==2.8.0", "torchaudio==2.8.0", "omnilingual-asr==0.2.0", "numpy==1.26.4", "pyarrow==20.0.0")
    .env({"FAIRSEQ2_CACHE_DIR": "/modeles/fairseq2"})
    .run_function(_telecharger_creole)
)

web_image = modal.Image.debian_slim(python_version="3.11").pip_install("fastapi[standard]==0.115.6", "httpx==0.27.2")


# ---------------------------------------------------------------------------
#  Petits outils Supabase (avec la clé de service : jamais envoyée au site)
# ---------------------------------------------------------------------------
def _sb():
    # strip() : un copier-coller depuis un tableau peut ajouter une tabulation ou un espace invisible
    url = os.environ["SUPABASE_URL"].strip().strip("`'\"").rstrip("/")
    cle = os.environ["SUPABASE_SERVICE_KEY"].strip().strip("`'\"")
    return url, {"apikey": cle, "Authorization": f"Bearer {cle}"}


def _maj_ia(chant_id: str, ia: dict):
    import httpx

    url, h = _sb()
    r = httpx.patch(
        f"{url}/rest/v1/chants",
        params={"id": f"eq.{chant_id}"},
        headers={**h, "Content-Type": "application/json", "Prefer": "return=minimal"},
        json={"ia": ia},
        timeout=30,
    )
    r.raise_for_status()


def _lire_ia(chant_id: str):
    import httpx

    url, h = _sb()
    r = httpx.get(f"{url}/rest/v1/chants", params={"id": f"eq.{chant_id}", "select": "ia"}, headers=h, timeout=30)
    r.raise_for_status()
    rows = r.json()
    return (rows[0].get("ia") or {}) if rows else None


def _maj_detail(chant_id: str, detail: dict):
    """Écrit ia.detail sans toucher au reste de ia (le site interdit qu'une analyse complète tourne en même temps)."""
    ia = _lire_ia(chant_id)
    if ia is None:
        return False
    ia = dict(ia)
    ia["detail"] = detail
    _maj_ia(chant_id, ia)
    return True


def _empreinte(audio: bytes) -> str:
    import hashlib

    return hashlib.sha256(audio).hexdigest()[:32]


def _detail_garde(ancien, empreinte=None):
    """Le piano et la guitare d'une séparation précédente, gardés tant que l'audio du chant n'a pas changé."""
    d = (ancien or {}).get("detail") if isinstance(ancien, dict) else None
    if not isinstance(d, dict) or d.get("etat") != "fini" or not isinstance(d.get("pistes"), dict):
        return None
    if empreinte is not None and d.get("empreinte") != empreinte:
        return None
    return d


def _en_cours(x, maintenant_ms):
    return isinstance(x, dict) and x.get("etat") in ("en_attente", "en_cours") and maintenant_ms - (x.get("debut") or 0) < 15 * 60 * 1000


def _encoder(pcm, canaux, debit, nom):
    """Piste compressée en AAC (.m4a), lisible sur tous les navigateurs, iPhone compris."""
    import subprocess

    chemin = f"/tmp/{nom}.m4a"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", "44100", "-ac", str(canaux), "-i", "-",
         "-c:a", "aac", "-b:a", debit, "-movflags", "+faststart", chemin],
        input=pcm, check=True,
    )
    return pathlib.Path(chemin).read_bytes()


def _maj_journal(analyse_id, statut: str, secondes=None):
    import httpx

    if analyse_id is None:
        return
    url, h = _sb()
    corps = {"statut": statut}
    if secondes is not None:
        corps["secondes"] = round(secondes, 1)
    httpx.patch(
        f"{url}/rest/v1/analyses",
        params={"id": f"eq.{analyse_id}"},
        headers={**h, "Content-Type": "application/json", "Prefer": "return=minimal"},
        json=corps,
        timeout=30,
    )


# ---------------------------------------------------------------------------
#  Paroles : nettoyage et découpage en lignes chantées
# ---------------------------------------------------------------------------
PHRASES_PARASITES = re.compile(
    r"sous-?titr|altyaz|untertitel|subtit|teksting|napisy|amara\.org|merci d'avoir regard|thanks? for watching|abonnez|subscribe|"
    r"like and subscribe|transcri(t|bed) by|www\.|\.com\b|♪|♫|^\W*$|^((musique|music|muzik\w*|m[üu]zik|m[uú]sica|applaudissements|rires)\W*)+$",
    re.IGNORECASE,
)
# phrases que Whisper invente seules dans les passages instrumentaux (on les retire quand elles forment tout un segment)
PHRASES_SEULES = re.compile(
    r"\W*(thank you( (so|very) much)?|thanks( a lot)?|merci( beaucoup)?|bye|you|okay|ok)\W*",
    re.IGNORECASE,
)


def _activite_voix(v16, sr=16000, pas=0.05):
    """Repère où la voix chante vraiment, à partir de l'énergie de la piste voix isolée."""
    import numpy as np

    hop = int(sr * pas)
    n = len(v16) // hop
    if n == 0:
        return np.zeros(0, dtype=bool), pas
    trames = v16[: n * hop].reshape(n, hop)
    rms = np.sqrt((trames ** 2).mean(axis=1) + 1e-12)
    ref = float(np.percentile(rms, 95))
    actif = rms > max(ref * 0.1, 1e-3)  # moins de 20 dB sous les passages chantés = silence
    # on bouche les petits trous (respirations) de moins de 0,4 s
    trou = int(0.4 / pas)
    i = 0
    while i < n:
        if not actif[i]:
            j = i
            while j < n and not actif[j]:
                j += 1
            if 0 < i and j < n and j - i <= trou:
                actif[i:j] = True
            i = j
        else:
            i += 1
    return actif, pas


def _zones_chantees(actif, pas, duree):
    """Transforme l'activité en zones [début, fin] (en secondes) pour ne donner à Whisper que le chant."""
    zones = []
    i, n = 0, len(actif)
    while i < n:
        if actif[i]:
            j = i
            while j < n and actif[j]:
                j += 1
            if (j - i) * pas >= 0.3:
                zones.append([max(0.0, i * pas - 0.3), min(duree, j * pas + 0.3)])
            i = j
        else:
            i += 1
    fusion = []
    for z in zones:  # on regroupe les zones séparées de moins de 1,5 s
        if fusion and z[0] - fusion[-1][1] < 1.5:
            fusion[-1][1] = z[1]
        else:
            fusion.append(z)
    return fusion


def _phrases(actif, pas, duree):
    """Phrases chantées (début, fin) d'après les pauses de la voix : 1 à 10 s, comme des lignes de paroles."""
    runs, i, n = [], 0, len(actif)
    while i < n:
        if actif[i]:
            j = i
            while j < n and actif[j]:
                j += 1
            runs.append([i * pas, j * pas])
            i = j
        else:
            i += 1
    fusion = []
    for a, b in runs:  # un bout trop court se colle au précédent s'il est proche
        if fusion and (b - a < 1.2 or fusion[-1][1] - fusion[-1][0] < 1.2) and a - fusion[-1][1] < 1.0 and b - fusion[-1][0] <= 10:
            fusion[-1][1] = b
        else:
            fusion.append([a, b])
    out = []
    for a, b in fusion:
        if b - a < 0.6:
            continue
        k = max(1, int((b - a) // 10) + (1 if (b - a) % 10 > 0.5 and b - a > 10 else 0))
        for x in range(k):
            out.append([round(max(0.0, a + (b - a) * x / k - 0.15), 2), round(min(duree, a + (b - a) * (x + 1) / k + 0.15), 2)])
    return out


def _groupes(phrases, max_s=25.0):
    """Phrases voisines regroupées (25 s au plus) : le modèle comprend mieux avec plus de contexte."""
    g = []
    for a, b in phrases:
        if g and b - g[-1][0][0] <= max_s and a - g[-1][-1][1] < 3.0:
            g[-1].append([a, b])
        else:
            g.append([[a, b]])
    return g


def _sans_boucle(texte):
    """Retire les boucles du modèle (« pa w pa w pa w… ») ; None si la ligne n'est presque qu'une boucle ou du bruit."""
    w, out, i = texte.split(), [], 0
    while i < len(w):
        saut = 0
        for k in range(1, min(5, len(w) - i) + 1):
            u, r = w[i:i + k], 1
            while w[i + r * k:i + (r + 1) * k] == u:
                r += 1
            if r >= 3:  # même bout de 1 à 5 mots au moins 3 fois de suite : on n'en garde qu'un
                out += u
                saut = r * k
                break
        if saut:
            i += saut
        else:
            out.append(w[i])
            i += 1
    t = " ".join(out)
    if not w or len(out) < 0.5 * len(w) or re.search(r"\d", t) or len(t) < 4:
        return None
    return t


def _repartir(groupe, textes_phrases):
    """Répartit le texte d'un groupe (le plus juste) entre ses phrases, en le calant sur le texte entendu
    phrase par phrase (moins juste, mais bien placé) : mots communs alignés, les autres suivent leurs voisins."""
    import difflib
    import unicodedata

    cle = lambda w: "".join(c for c in unicodedata.normalize("NFD", w.lower()) if unicodedata.category(c) != "Mn" and c.isalnum())
    gw, pw, idx = (groupe or "").split(), [], []
    for i, t in enumerate(textes_phrases):
        for w in (t or "").split():
            pw.append(w)
            idx.append(i)
    if not gw:
        return list(textes_phrases)
    lab = [None] * len(gw)
    for a, b, n in difflib.SequenceMatcher(None, [cle(w) for w in gw], [cle(w) for w in pw], autojunk=False).get_matching_blocks():
        for x in range(n):
            lab[a + x] = idx[b + x]
    if all(v is None for v in lab):  # rien en commun : au prorata du nombre de phrases
        lab = [min(len(textes_phrases) - 1, i * len(textes_phrases) // len(gw)) for i in range(len(gw))]
    der = None
    for i in range(len(gw)):
        if lab[i] is None:
            lab[i] = der
        else:
            der = lab[i]
    suiv = None
    for i in range(len(gw) - 1, -1, -1):
        if lab[i] is None:
            lab[i] = suiv
        else:
            suiv = lab[i]
    out = [[] for _ in textes_phrases]
    for w, v in zip(gw, lab):
        out[v or 0].append(w)
    return [" ".join(o) for o in out]


def _couverture(actif, pas, debut, fin):
    a, b = int(debut / pas), max(int(debut / pas) + 1, int(fin / pas))
    morceau = actif[a:b]
    return float(morceau.mean()) if len(morceau) else 0.0


def _choisir_langue(model, v16, actif, pas, sr=16000):
    """Détecte la langue sur les 30 secondes les plus chantées (et non sur l'intro, souvent instrumentale)."""
    import numpy as np
    import whisper

    fen = int(30 / pas)
    if len(actif) <= fen:
        debut = 0
    else:
        cumul = np.concatenate([[0], np.cumsum(actif.astype(np.int32))])
        sommes = cumul[fen:] - cumul[:-fen]
        debut = int(np.argmax(sommes))
    morceau = v16[int(debut * pas * sr): int(debut * pas * sr) + 30 * sr]
    mel = whisper.log_mel_spectrogram(whisper.pad_or_trim(morceau), n_mels=model.dims.n_mels).to(model.device)
    _, probs = model.detect_language(mel)
    return max(probs, key=probs.get)


def _rejet(s, actif, pas):
    """Raison pour laquelle un segment de Whisper est écarté, ou None s'il est gardé."""
    texte = (s.get("text") or "").strip()
    if not texte or PHRASES_PARASITES.search(texte) or PHRASES_SEULES.fullmatch(texte):
        return "phrase parasite"
    if s.get("compression_ratio", 0) > 2.4:  # boucle de répétition typique d'une hallucination
        return "répétition"
    if s.get("avg_logprob", 0) < -1.2:
        return "confiance trop basse"
    if s.get("no_speech_prob", 0) > 0.7 and s.get("avg_logprob", 0) < -0.6:
        return "pas de parole"
    if _couverture(actif, pas, s["start"], s["end"]) < 0.25:  # pas de voix à cet endroit : texte inventé
        return "pas de voix détectée"
    return None


def _lignes(segments, actif, pas):
    """Filtre les segments douteux puis redécoupe les mots en lignes chantées."""
    mots = []
    for s in segments:
        if _rejet(s, actif, pas):
            continue
        for w in s.get("words") or []:
            t = (w.get("word") or "").strip()
            if t and not PHRASES_PARASITES.fullmatch(t):
                mots.append({"t": t, "s": float(w["start"]), "e": float(w["end"])})

    lignes, cur = [], []

    def fermer():
        if cur:
            texte = re.sub(r"\s+", " ", " ".join(m["t"] for m in cur)).strip()
            texte = re.sub(r"\s+([,.!?;:])", r"\1", texte)
            if texte and not PHRASES_PARASITES.search(texte):
                texte = texte[0].upper() + texte[1:]
                lignes.append({"t": texte[:160], "s": round(cur[0]["s"], 2), "e": round(cur[-1]["e"], 2)})
            cur.clear()

    for m in mots:
        if cur:
            ecart = m["s"] - cur[-1]["e"]
            longueur = m["e"] - cur[0]["s"]
            fin_phrase = bool(re.search(r"[.!?;:,]$", cur[-1]["t"]))
            if ecart > 0.6 or len(cur) >= 14 or longueur > 9 or (longueur > 6 and (fin_phrase or ecart > 0.25)) or (fin_phrase and ecart > 0.3):
                fermer()
        cur.append(m)
    fermer()

    propres = []
    for l in lignes:  # doublons exacts collés (même texte qui redémarre au même endroit)
        if propres and l["t"].lower() == propres[-1]["t"].lower() and l["s"] - propres[-1]["s"] < 0.5:
            continue
        propres.append(l)
    return propres


# ---------------------------------------------------------------------------
#  Le moteur d'analyse (carte graphique)
# ---------------------------------------------------------------------------
@app.cls(image=gpu_image, gpu="T4", secrets=[secret], timeout=900, scaledown_window=60, max_containers=2)
class Analyseur:
    @modal.enter()
    def charger(self):
        import torch
        import whisper
        from demucs.pretrained import get_model

        t0 = time.time()
        self.demucs = get_model("htdemucs").cuda().eval()
        self.whisper = whisper.load_model("turbo", device="cuda", download_root="/modeles/whisper")
        torch.backends.cudnn.benchmark = True
        self.temps = None
        try:  # temps et accords : si un modèle manque, le reste de l'analyse marche quand même
            import tempfile

            from beat_this.inference import Audio2Beats
            from grille import LISTE
            from lv_chordia.chord_recognition import load_ensemble
            from lv_chordia.extractors.xhmm_ismir import XHMMDecoder

            f = pathlib.Path(tempfile.mkdtemp()) / "accords.txt"
            f.write_text("\n".join(LISTE))
            self.hmm = XHMMDecoder(template_file=str(f))
            self.accords = load_ensemble(True)
            self.temps = Audio2Beats(checkpoint_path="final0", device="cuda", dbn=False)
        except Exception as e:
            print("ERREUR modèles d'accords", repr(e))
        self.chargement = time.time() - t0

    def _grille(self, mono, pistes, duree):
        """Temps (Beat This) puis accords (lv-chordia, moyenne du mélange, de la musique et de l'harmonie seule)."""
        import librosa
        import numpy as np
        from grille import grille, mesures

        temps, forts = self.temps(mono, 44100)
        beats, bpb, down = mesures([float(x) for x in temps], [float(x) for x in forts], duree)
        tous = []
        for x in (mono, pistes["bass"] + pistes["other"] + pistes["drums"], pistes["bass"] + pistes["other"]):
            cqt = _cqt(librosa, np, librosa.resample(x.astype(np.float32), orig_sr=44100, target_sr=22050))
            tous += [net.inference(cqt) for net in self.accords]
        pr = [np.mean([p[i] for p in tous], axis=0) for i in range(len(tous[0]))]

        n, dt = pr[0].shape[0], 512 / 22050
        bornes = [int(round(b / dt)) for b in beats]
        arr = np.zeros(n, dtype=np.int8)  # un accord ne change que sur un temps, plus volontiers au début de la mesure
        for k, i in enumerate(bornes):
            if 0 <= i < n:
                pos = (k - down) % bpb
                arr[i] = 2 if pos == 0 else 3 if bpb in (4, 6) and pos == bpb // 2 else 4
        with np.errstate(divide="ignore"):
            tags = self.hmm.decode(pr, arr)
        triade = {nom: a[0] for a, nom in self.hmm.known_chord_array}
        par_temps = []
        for a, b in zip(bornes, bornes[1:]):
            a = min(max(0, a), n - 1)
            z = max(a + 1, min(b, n))
            tag = tags[min(n - 1, (a + z) // 2)]
            m = pr[0][a:z].mean(axis=0)
            # confiance : la fondamentale choisie contre la meilleure autre, et majeur contre mineur
            q0, par_note = triade.get(tag, 0), [float(sum(m[1 + r + 12 * k] for k in range(6))) for r in range(12)]
            cf = 1.0
            if q0 > 0:
                r0 = (q0 - 1) % 12
                cf = par_note[r0] / (par_note[r0] + max(v for r, v in enumerate(par_note) if r != r0) + 1e-9)
                if q0 <= 24:
                    cf = min(cf, float(m[q0] / (m[q0] + m[q0 + 12 if q0 <= 12 else q0 - 12] + 1e-9)))
            par_temps.append((tag, cf, {((q - 1) % 12, "m" if q > 12 else ""): float(m[q]) for q in range(1, 25)}))
        return grille(beats, bpb, down, par_temps, duree)

    def _analyser(self, audio: bytes, langue=None, etape=lambda e: None, diag=None, creole_mode="groupes"):
        import subprocess
        from concurrent.futures import ThreadPoolExecutor

        import numpy as np
        import torch
        from demucs.apply import apply_model

        t, t0 = {}, time.time()
        with open("/tmp/entree", "wb") as f:
            f.write(audio)
        brut = subprocess.run(
            ["ffmpeg", "-v", "error", "-i", "/tmp/entree", "-f", "f32le", "-ac", "2", "-ar", "44100", "-"],
            capture_output=True, check=True,
        ).stdout
        wav = torch.from_numpy(np.frombuffer(brut, dtype=np.float32).copy().reshape(-1, 2).T)
        duree = wav.shape[1] / 44100
        if duree < 5:
            raise ValueError("Audio trop court.")
        if duree > 15 * 60:
            raise ValueError("Audio trop long (15 minutes maximum).")
        t["lecture"] = time.time() - t0

        etape("separation")
        t1 = time.time()
        ref = wav.mean(0)
        moy, ecart = ref.mean(), ref.std() + 1e-8
        with torch.no_grad():
            out = apply_model(self.demucs, ((wav - moy) / ecart)[None].cuda(), device="cuda", split=True, overlap=0.25, progress=False)[0]
        out = (out * ecart + moy).cpu()
        torch.cuda.synchronize()
        noms = list(self.demucs.sources)
        voix_st = out[noms.index("vocals")]
        musique = sum(out[i] for i, n in enumerate(noms) if n != "vocals")
        t["separation"] = time.time() - t1

        etape("accords")
        t1, g = time.time(), None
        if self.temps is not None:
            try:
                g = self._grille(ref.numpy(), {n: out[i].mean(0).numpy() for i, n in enumerate(noms)}, duree)
            except Exception as e:
                print("ERREUR accords", repr(e))
        t["accords"] = time.time() - t1

        # pistes compressées en AAC (.m4a), lisibles sur tous les navigateurs, iPhone compris
        t1 = time.time()
        encoder = _encoder

        voix_mono = voix_st.mean(0).numpy().astype(np.float32)
        a_encoder = {
            "voix": (voix_mono.tobytes(), 1, "64k"),
            "musique": (musique.T.contiguous().numpy().astype(np.float32).tobytes(), 2, "96k"),
        }
        # pistes de travail (mono, légères) : le site s'en sert pour les temps, la basse et les accords
        for nom, source, debit in (("basse", "bass", "48k"), ("batterie", "drums", "48k"), ("autres", "other", "64k")):
            a_encoder[nom] = (out[noms.index(source)].mean(0).numpy().astype(np.float32).tobytes(), 1, debit)
        with ThreadPoolExecutor(5) as ex:
            taches = {nom: ex.submit(encoder, *v, nom) for nom, v in a_encoder.items()}
            pistes = {nom: f.result() for nom, f in taches.items()}
        t["pistes"] = time.time() - t1

        etape("paroles")
        t1 = time.time()
        v16 = np.frombuffer(
            subprocess.run(
                ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", "44100", "-ac", "1", "-i", "-", "-f", "f32le", "-ar", "16000", "-ac", "1", "-"],
                input=voix_mono.tobytes(), capture_output=True, check=True,
            ).stdout,
            dtype=np.float32,
        ).copy()
        actif, pas = _activite_voix(v16)
        zones = _zones_chantees(actif, pas, len(v16) / 16000)
        lignes, langue_trouvee, moteur = [], langue, "whisper"
        t["l4"] = 0.0
        if CREOLE_ACTIF and zones and actif.mean() > 0.03 and (langue or "") == "ht":
            # créole : Omnilingual (Meta) phrase par phrase ; Whisper reste le secours
            try:
                phrases = _phrases(actif, pas, len(v16) / 16000)
                # Le modèle écrit mieux avec du contexte (morceaux de 25 s : 83 % de mots justes, contre 64 % phrase
                # par phrase, mesuré sur « Mèsi bokou ») mais ne donne pas de temps. On fait donc les deux, en un seul
                # passage : le texte vient des groupes, la place de chaque mot vient des phrases.
                propre = lambda x: _sans_boucle(re.sub(r"\s+", " ", x or "").strip()) or ""
                groupes = _groupes(phrases) if creole_mode == "groupes" else [[p] for p in phrases]
                t1b = time.time()
                # (ne pas appeler ces variables « g » : g contient la grille d'accords, une boucle l'écrasait en créole)
                c = Creole().transcrire.remote(v16.tobytes(), phrases + [[grp[0][0], grp[-1][1]] for grp in groupes if len(grp) > 1])
                t["l4"] = time.time() - t1b
                par_phrase, par_groupe, k = c["textes"][:len(phrases)], iter(c["textes"][len(phrases):]), 0
                for grp in groupes:
                    tp = [propre(x) for x in par_phrase[k:k + len(grp)]]
                    k += len(grp)
                    bouts = _repartir(propre(next(par_groupe)), tp) if len(grp) > 1 else tp
                    for (a, b), bout in zip(grp, bouts):
                        if bout and not PHRASES_PARASITES.search(bout):
                            lignes.append({"t": (bout[0].upper() + bout[1:])[:160], "s": a, "e": b})
                moteur = "omnilingual"
                if diag is not None:
                    diag["phrases"] = phrases
            except Exception as e:
                print("ERREUR créole (Omnilingual), on garde Whisper", repr(e))
                lignes = []
        if zones and actif.mean() > 0.03 and moteur == "whisper":  # sinon : morceau instrumental, pas de paroles
            if not langue_trouvee:
                langue_trouvee = _choisir_langue(self.whisper, v16, actif, pas)
            torch.manual_seed(0)  # mêmes paroles à chaque analyse du même chant
            res = self.whisper.transcribe(
                v16,
                language=langue_trouvee,
                task="transcribe",
                temperature=(0.0, 0.2, 0.4, 0.6),
                beam_size=5,
                best_of=5,
                condition_on_previous_text=False,  # évite les boucles de répétition
                compression_ratio_threshold=2.4,
                logprob_threshold=-1.0,
                no_speech_threshold=0.6,
                word_timestamps=True,
                hallucination_silence_threshold=2.0,
                clip_timestamps=[x for z in zones for x in z],  # Whisper n'écoute que les passages chantés
                fp16=True,
                verbose=None,
            )
            lignes = _lignes(res["segments"], actif, pas)
            if diag is not None:
                diag["segments"] = [
                    {"s": round(s["start"], 1), "e": round(s["end"], 1), "t": s["text"].strip()[:90],
                     "logprob": round(s.get("avg_logprob", 0), 2), "no_speech": round(s.get("no_speech_prob", 0), 2),
                     "compression": round(s.get("compression_ratio", 0), 2),
                     "voix": round(_couverture(actif, pas, s["start"], s["end"]), 2), "rejet": _rejet(s, actif, pas)}
                    for s in res["segments"]
                ]
        if diag is not None:
            diag.update(v16=v16, actif_moyen=round(float(actif.mean()), 3), zones=[[round(a, 1), round(b, 1)] for a, b in zones])
        t["paroles"] = time.time() - t1
        t["total"] = time.time() - t0
        return {"duree": duree, "grille": g, "pistes": pistes, "lignes": lignes, "langue": langue_trouvee, "moteur": moteur, "t": t}

    @modal.method()
    def lancer(self, chant_id: str, owner: str, audio_path: str, analyse_id=None, langue=None):
        import httpx

        debut = time.time()
        url, h = _sb()
        ia = {"etat": "en_cours", "etape": "telechargement", "version": VERSION, "debut": int(debut * 1000)}
        try:  # piano et guitare déjà séparés : on les garde pendant l'analyse (vérifiés plus bas sur l'audio)
            garde = _detail_garde(_lire_ia(chant_id))
        except Exception:
            garde = None
        if garde:
            ia["detail"] = garde

        def etape(e):
            ia["etape"] = e
            try:
                _maj_ia(chant_id, ia)
            except Exception:
                pass

        try:
            etape("telechargement")
            r = httpx.get(f"{url}/storage/v1/object/audio/{audio_path}", headers=h, timeout=120)
            r.raise_for_status()
            garde = _detail_garde({"detail": garde}, _empreinte(r.content))
            if garde:
                ia["detail"] = garde
            else:
                ia.pop("detail", None)
            res = self._analyser(r.content, langue, etape)

            etape("envoi")
            chemins = {}
            for nom, data in res["pistes"].items():
                chemin = f"{owner}/{chant_id}/{nom}.m4a"
                up = httpx.post(
                    f"{url}/storage/v1/object/audio/{chemin}",
                    headers={**h, "Content-Type": "audio/mp4", "x-upsert": "true", "Cache-Control": "3600"},
                    content=data,
                    timeout=120,
                )
                up.raise_for_status()
                chemins[nom] = chemin

            secondes = time.time() - debut
            fin = {
                "etat": "fini",
                "version": VERSION,
                "pistes": chemins,
                "grille": res["grille"],
                "paroles": res["lignes"],
                "langue": res["langue"],
                "paroles_moteur": res.get("moteur", "whisper"),
                "duree": round(res["duree"], 2),
                "secondes": round(secondes, 1),
                "cout_centimes": round((secondes * T4_PAR_SECONDE + res["t"].get("l4", 0) * L4_PAR_SECONDE) * 100, 2),
                "fini": int(time.time() * 1000),
            }
            if garde:
                fin["detail"] = garde
            _maj_ia(chant_id, fin)
            _maj_journal(analyse_id, "fini", secondes)
        except Exception as e:  # on remonte une erreur lisible au site
            msg = str(e) if isinstance(e, ValueError) else "L'analyse a échoué sur le serveur."
            print("ERREUR", chant_id, repr(e))
            try:
                err = {"etat": "erreur", "message": msg, "version": VERSION, "fini": int(time.time() * 1000)}
                if ia.get("detail"):
                    err["detail"] = ia["detail"]
                _maj_ia(chant_id, err)
            finally:
                _maj_journal(analyse_id, "erreur", time.time() - debut)

    @modal.method()
    def tester(self, audio: bytes, langue=None, rendre_pistes=False):
        res = self._analyser(audio, langue)
        res["tailles"] = {k: len(v) for k, v in res["pistes"].items()}
        if not rendre_pistes:
            res.pop("pistes")
        res["chargement"] = self.chargement
        return res

    @modal.method()
    def tester_titre(self, titre: str, langue=None, creole_mode="groupes"):
        """Essai sans rien écrire sur un chant de la bibliothèque, trouvé par son titre (lecture seule)."""
        import httpx

        url, h = _sb()
        r = httpx.get(f"{url}/rest/v1/chants", params={"select": "id,audio_path,detail->>title"}, headers=h, timeout=60)
        r.raise_for_status()
        vus = [c for c in r.json() if titre.lower() in (c.get("title") or "").lower() and c.get("audio_path")]
        if len(vus) != 1:
            raise ValueError(f"{len(vus)} chant(s) trouvé(s) pour « {titre} »")
        a = httpx.get(f"{url}/storage/v1/object/audio/{vus[0]['audio_path']}", headers=h, timeout=120)
        a.raise_for_status()
        res = self._analyser(a.content, langue, creole_mode=creole_mode)
        res.pop("pistes")
        res["chargement"] = self.chargement
        return res

    @modal.method()
    def diagnostiquer(self, audio_path: str, langue=None):
        """Pour comprendre des paroles manquantes : ce que Whisper entend et ce que les filtres écartent."""
        import httpx
        import numpy as np
        import torch

        url, h = _sb()
        r = httpx.get(f"{url}/storage/v1/object/audio/{audio_path}", headers=h, timeout=120)
        r.raise_for_status()
        diag = {}
        res = self._analyser(r.content, langue, diag=diag)
        v16 = diag.pop("v16")
        # comparaison : Whisper sur toute la piste voix, sans découpage ni filtres
        torch.manual_seed(0)
        brut = self.whisper.transcribe(v16, language=res["langue"], task="transcribe", temperature=0.0,
                                       condition_on_previous_text=False, fp16=True, verbose=None)
        diag["sans_filtre"] = [{"s": round(s["start"], 1), "t": s["text"].strip()[:90], "logprob": round(s["avg_logprob"], 2),
                                "no_speech": round(s["no_speech_prob"], 2)} for s in brut["segments"]]
        # et sur le mélange d'origine (sans séparation) : la voix a-t-elle été perdue par Demucs ?
        import subprocess

        with open("/tmp/diag_entree", "wb") as f:
            f.write(r.content)
        m16 = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", "/tmp/diag_entree", "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
                                           capture_output=True, check=True).stdout, dtype=np.float32).copy()
        torch.manual_seed(0)
        melange = self.whisper.transcribe(m16, language=res["langue"], task="transcribe", temperature=0.0,
                                          condition_on_previous_text=False, fp16=True, verbose=None)
        diag["melange"] = [{"s": round(s["start"], 1), "t": s["text"].strip()[:90], "logprob": round(s["avg_logprob"], 2)} for s in melange["segments"]]
        rms = np.sqrt(np.convolve(v16 ** 2, np.ones(16000) / 16000, mode="valid")[::16000] + 1e-12)
        diag["voix_rms_par_seconde"] = [round(float(x), 4) for x in rms]
        diag["langue"], diag["lignes"] = res["langue"], res["lignes"]
        import json

        return json.dumps(diag, ensure_ascii=False, default=float)  # texte : le PC n'a pas besoin de numpy pour le lire


# ---------------------------------------------------------------------------
#  La porte d'entrée appelée par le site (petit serveur sans carte graphique)
# ---------------------------------------------------------------------------
# ---------------------------------------------------------------------------
#  Piano et guitare, à la demande : serveur à part (son propre modèle, sa propre installation)
# ---------------------------------------------------------------------------
@app.cls(image=detail_image, gpu="T4", secrets=[secret], timeout=900, scaledown_window=60, max_containers=2)
class Separateur:
    @modal.enter()
    def charger(self):
        import torch
        import yaml
        from bs_roformer import DEFAULT_MODEL, ensure_model_assets, get_model_from_config
        from bs_roformer.inference import SafeLoaderWithTuple
        from bs_roformer.utils import load_checkpoint_state
        from ml_collections import ConfigDict

        t0 = time.time()
        ckpt, cfg = ensure_model_assets(DEFAULT_MODEL, models_dir=BSR_DIR, download_missing=False)
        with open(cfg) as f:
            self.config = ConfigDict(yaml.load(f, Loader=SafeLoaderWithTuple))
        modele = get_model_from_config("bs_roformer", self.config)
        modele.load_state_dict(load_checkpoint_state(ckpt, map_location="cpu"))  # torch.load sûr (poids seulement)
        self.modele = modele.cuda().eval()
        torch.backends.cudnn.benchmark = True
        self.chargement = time.time() - t0

    # ---------------- piano et guitare, à la demande ----------------
    def _separer_detail(self, audio: bytes):
        import subprocess
        from concurrent.futures import ThreadPoolExecutor

        import numpy as np
        import torch
        from bs_roformer.utils import demix_track

        t, t0 = {}, time.time()
        with open("/tmp/entree_detail", "wb") as f:
            f.write(audio)
        brut = subprocess.run(
            ["ffmpeg", "-v", "error", "-i", "/tmp/entree_detail", "-f", "f32le", "-ac", "2", "-ar", "44100", "-"],
            capture_output=True, check=True,
        ).stdout
        wav = torch.from_numpy(np.frombuffer(brut, dtype=np.float32).copy().reshape(-1, 2).T)
        duree = wav.shape[1] / 44100
        if duree < 5:
            raise ValueError("Audio trop court.")
        if duree > 15 * 60:
            raise ValueError("Audio trop long (15 minutes maximum).")

        t1 = time.time()
        ref = wav.mean(0)
        out, _ = demix_track(self.config, self.modele, wav, "cuda")  # morceaux de 13 s, chevauchés, sans hasard
        torch.cuda.synchronize()
        t["separation"] = time.time() - t1

        t1 = time.time()
        mono = {n: np.ascontiguousarray(out[n].mean(0), dtype=np.float32) for n in ("piano", "guitar", "other")}
        rms = lambda x: float(np.sqrt(np.mean(x.astype(np.float64) ** 2)) + 1e-12)
        ref_rms = rms(ref.numpy())
        # part de chaque instrument dans le chant : sert au site à dire « peu ou pas de piano entendu »
        part = {k: round(min(1.0, rms(mono[src]) / ref_rms), 3) for k, src in (("piano", "piano"), ("guitare", "guitar"), ("reste", "other"))}
        a_encoder = {"piano": (mono["piano"].tobytes(), 1, "64k"), "guitare": (mono["guitar"].tobytes(), 1, "64k"), "reste": (mono["other"].tobytes(), 1, "48k")}
        with ThreadPoolExecutor(3) as ex:
            taches = {nom: ex.submit(_encoder, *v, nom) for nom, v in a_encoder.items()}
            pistes = {nom: f.result() for nom, f in taches.items()}
        t["pistes"] = time.time() - t1
        t["total"] = time.time() - t0
        return {"duree": duree, "pistes": pistes, "part": part, "t": t}

    @modal.method()
    def separer(self, chant_id: str, owner: str, audio_path: str, analyse_id=None):
        import httpx

        debut = time.time()
        url, h = _sb()
        d = {"etat": "en_cours", "etape": "telechargement", "version": DETAIL_VERSION, "modele": MODELE_DETAIL, "debut": int(debut * 1000)}

        def etape(e):
            d["etape"] = e
            try:
                _maj_detail(chant_id, d)
            except Exception:
                pass

        try:
            etape("telechargement")
            r = httpx.get(f"{url}/storage/v1/object/audio/{audio_path}", headers=h, timeout=120)
            r.raise_for_status()
            etape("separation")
            res = self._separer_detail(r.content)

            etape("envoi")
            chemins = {}
            for nom, data in res["pistes"].items():
                chemin = f"{owner}/{chant_id}/{nom}.m4a"
                up = httpx.post(
                    f"{url}/storage/v1/object/audio/{chemin}",
                    headers={**h, "Content-Type": "audio/mp4", "x-upsert": "true", "Cache-Control": "3600"},
                    content=data,
                    timeout=120,
                )
                up.raise_for_status()
                chemins[nom] = chemin

            secondes = time.time() - debut
            _maj_detail(chant_id, {
                "etat": "fini",
                "version": DETAIL_VERSION,
                "modele": MODELE_DETAIL,
                "pistes": chemins,
                "part": res["part"],
                "empreinte": _empreinte(r.content),
                "secondes": round(secondes, 1),
                "cout_centimes": round(secondes * T4_PAR_SECONDE * 100, 2),
                "fini": int(time.time() * 1000),
            })
            _maj_journal(analyse_id, "fini", secondes)
        except Exception as e:
            msg = str(e) if isinstance(e, ValueError) else "La séparation du piano et de la guitare a échoué sur le serveur."
            print("ERREUR détail", chant_id, repr(e))
            try:
                _maj_detail(chant_id, {"etat": "erreur", "message": msg, "version": DETAIL_VERSION, "fini": int(time.time() * 1000)})
            finally:
                _maj_journal(analyse_id, "erreur", time.time() - debut)

    @modal.method()
    def tester_detail(self, audio: bytes = None, rendre_pistes=False, titre=None):
        """Essai sans rien écrire : un fichier du PC, ou un chant de la bibliothèque trouvé par son titre (lecture seule)."""
        if titre:
            import httpx

            url, h = _sb()
            r = httpx.get(f"{url}/rest/v1/chants", params={"select": "id,audio_path,detail->>title"}, headers=h, timeout=60)
            r.raise_for_status()
            vus = [c for c in r.json() if titre.lower() in (c.get("title") or "").lower() and c.get("audio_path")]
            if len(vus) != 1:
                raise ValueError(f"{len(vus)} chant(s) trouvé(s) pour « {titre} » : " + ", ".join(c.get("title") or "?" for c in vus))
            a = httpx.get(f"{url}/storage/v1/object/audio/{vus[0]['audio_path']}", headers=h, timeout=120)
            a.raise_for_status()
            audio = a.content
        res = self._separer_detail(audio)
        res["tailles"] = {k: len(v) for k, v in res["pistes"].items()}
        res["chargement"] = self.chargement
        if not rendre_pistes:
            res.pop("pistes")
        return res


@app.cls(image=creole_image, gpu="L4", timeout=600, scaledown_window=60, max_containers=1)
class Creole:
    """Paroles en créole haïtien : Omnilingual ASR 7B (Meta), sur des phrases de moins de 40 s."""

    @modal.enter()
    def charger(self):
        from omnilingual_asr.models.inference.pipeline import ASRInferencePipeline

        t0 = time.time()
        self.pipe = ASRInferencePipeline(model_card=CREOLE_CARTE)
        self.chargement = time.time() - t0

    @modal.method()
    def transcrire(self, v16: bytes, phrases: list):
        import numpy as np

        x = np.frombuffer(v16, dtype=np.float32)
        morceaux = [{"waveform": x[int(a * 16000): int(b * 16000)].copy(), "sample_rate": 16000} for a, b in phrases]
        t0 = time.time()
        textes = self.pipe.transcribe(morceaux, lang=["hat_Latn"] * len(morceaux), batch_size=8) if morceaux else []
        return {"textes": textes, "secondes": round(time.time() - t0, 1), "chargement": round(self.chargement, 1)}


@app.function(image=web_image, secrets=[secret], max_containers=1)
@modal.concurrent(max_inputs=20)
@modal.asgi_app()
def api():
    from datetime import datetime, timedelta, timezone

    import httpx
    from fastapi import FastAPI, Header, HTTPException
    from fastapi.middleware.cors import CORSMiddleware
    from pydantic import BaseModel

    web = FastAPI(title="LéviLab IA")
    web.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],  # l'accès est protégé par la connexion Supabase, pas par l'origine
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["authorization", "content-type"],
    )

    class Demande(BaseModel):
        chant: str
        langue: str | None = None

    from fastapi import Request
    from fastapi.responses import JSONResponse

    # erreur imprévue : réponse lisible par le site (une 500 brute arrive sans en-tête CORS et le navigateur la masque)
    @web.exception_handler(Exception)
    async def erreur_imprevue(request: Request, exc: Exception):
        print("ERREUR /analyse", repr(exc))
        return JSONResponse(
            status_code=500,
            content={"detail": "Le serveur d'analyse a rencontré un problème. Réessaie dans un instant."},
            headers={"Access-Control-Allow-Origin": "*"},
        )

    @web.get("/sante")
    def sante():
        return {"ok": True, "version": VERSION}

    def controler(c, url, h, jeton, chant_id):
        """Connexion, membre, chant existant, propriétaire ou admin. Renvoie (uid, admin, chant)."""
        if not jeton:
            raise HTTPException(401, "Connecte-toi pour lancer une analyse.")
        if not re.fullmatch(r"[A-Za-z0-9_-]{4,40}", chant_id):
            raise HTTPException(400, "Chant inconnu.")
        u = c.get(f"{url}/auth/v1/user", headers={"apikey": h["apikey"], "Authorization": f"Bearer {jeton}"})
        if u.status_code != 200:
            raise HTTPException(401, "Session expirée : reconnecte-toi.")
        user = u.json()
        uid, email = user["id"], (user.get("email") or "").lower()

        m = c.get(f"{url}/rest/v1/membres", params={"email": f"eq.{email}", "select": "role"}, headers=h).json()
        if not m:
            raise HTTPException(403, "Ton compte n'est pas encore membre de LéviLab.")
        admin = m[0]["role"] == "admin"

        rows = c.get(f"{url}/rest/v1/chants", params={"id": f"eq.{chant_id}", "select": "id,owner,audio_path,ia"}, headers=h).json()
        if not rows:
            raise HTTPException(404, "Ce chant n'est pas dans la bibliothèque.")
        chant = rows[0]
        if chant["owner"] != uid and not admin:
            raise HTTPException(403, "Seule la personne qui a ajouté ce chant peut lancer son analyse.")
        if not chant.get("audio_path"):
            raise HTTPException(400, "Ce chant n'a pas d'audio.")
        return uid, admin, chant

    def journal(c, url, h, uid, admin, chant_id):
        """Quota sur 24 h (analyses et séparations comptent ensemble), puis ligne du journal."""
        depuis = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
        q = c.get(
            f"{url}/rest/v1/analyses",
            params={"user_id": f"eq.{uid}", "cree_le": f"gte.{depuis}", "select": "id"},
            headers={**h, "Prefer": "count=exact", "Range": "0-0"},
        )
        deja = int((q.headers.get("content-range") or "*/0").split("/")[-1] or 0)
        if deja >= (QUOTA_JOUR_ADMIN if admin else QUOTA_JOUR):
            raise HTTPException(429, "Limite d'analyses atteinte pour aujourd'hui, réessaie demain.")

        j = c.post(
            f"{url}/rest/v1/analyses",
            headers={**h, "Content-Type": "application/json", "Prefer": "return=representation"},
            json={"user_id": uid, "chant_id": chant_id, "statut": "en_attente"},
        )
        j.raise_for_status()
        return j.json()[0]["id"]

    @web.post("/analyse")
    def analyse(d: Demande, authorization: str = Header(default="")):
        url, h = _sb()
        langue = d.langue if d.langue in ("fr", "en", "es", "ht", "pt", "de", "it") else None
        with httpx.Client(timeout=20) as c:
            uid, admin, chant = controler(c, url, h, authorization.removeprefix("Bearer ").strip(), d.chant)
            ia, maintenant = chant.get("ia") or {}, time.time() * 1000
            if _en_cours(ia, maintenant):
                return {"ok": True, "deja": True}
            if _en_cours(ia.get("detail"), maintenant):
                raise HTTPException(409, "Le piano et la guitare sont en train d'être séparés : attends la fin (environ une minute).")
            analyse_id = journal(c, url, h, uid, admin, d.chant)

        attente = {"etat": "en_attente", "version": VERSION, "debut": int(time.time() * 1000)}
        garde = _detail_garde(ia)
        if garde:  # vérifié sur l'audio par l'analyse elle-même
            attente["detail"] = garde
        _maj_ia(d.chant, attente)
        Analyseur().lancer.spawn(d.chant, chant["owner"], chant["audio_path"], analyse_id, langue)
        return {"ok": True}

    class DemandeDetail(BaseModel):
        chant: str

    @web.post("/separer")
    def separer(d: DemandeDetail, authorization: str = Header(default="")):
        url, h = _sb()
        with httpx.Client(timeout=20) as c:
            uid, admin, chant = controler(c, url, h, authorization.removeprefix("Bearer ").strip(), d.chant)
            ia, maintenant = chant.get("ia") or {}, time.time() * 1000
            if _en_cours(ia.get("detail"), maintenant):
                return {"ok": True, "deja": True}
            if _en_cours(ia, maintenant):
                raise HTTPException(409, "L'analyse IA de ce chant est en cours : attends la fin, puis sépare le piano et la guitare.")
            pistes = ia.get("pistes") if isinstance(ia.get("pistes"), dict) else {}
            if ia.get("etat") != "fini" or not all(k in pistes for k in ("voix", "basse", "batterie")):
                raise HTTPException(400, "Relance d'abord l'analyse IA de ce chant : il faut la voix, la basse et la batterie séparées.")
            analyse_id = journal(c, url, h, uid, admin, d.chant)
            ia = dict(ia)
            ia["detail"] = {"etat": "en_attente", "version": DETAIL_VERSION, "debut": int(time.time() * 1000)}
        _maj_ia(d.chant, ia)
        Separateur().separer.spawn(d.chant, chant["owner"], chant["audio_path"], analyse_id)
        return {"ok": True}

    return web


# ---------------------------------------------------------------------------
#  Essai depuis le PC :  py -m modal run levilab_modal.py --fichier chant.mp3
# ---------------------------------------------------------------------------
@app.local_entrypoint()
def main(fichier: str = "chant.mp3", langue: str = "", fois: int = 2, pistes: str = ""):
    data = pathlib.Path(fichier).read_bytes()
    print(f"Chant : {fichier} ({len(data) / 1e6:.1f} Mo)")
    a = Analyseur()
    precedent = None
    for essai in range(1, fois + 1):
        t0 = time.time()
        r = a.tester.remote(data, langue or None, bool(pistes))
        if pistes:  # --pistes dossier : garde les pistes séparées sur le PC
            for k, v in r["pistes"].items():
                (pathlib.Path(pistes) / f"{k}.m4a").write_bytes(v)
        print(f"\n=== Essai {essai} ===")
        print(f"Durée du chant : {r['duree']:.0f} s · langue {r['langue']} · {len(r['lignes'])} lignes")
        for k, v in r["t"].items():
            print(f"  {k:12s} {v:6.1f} s")
        print(f"  chargement des modèles (1re fois seulement) : {r['chargement']:.1f} s")
        print(f"  attente vue du PC : {time.time() - t0:.1f} s · coût ≈ {r['t']['total'] * T4_PAR_SECONDE * 100:.2f} centime(s)")
        print("  pistes : " + ", ".join(f"{k} {v / 1e6:.1f} Mo" for k, v in r["tailles"].items()))
        for l in r["lignes"]:
            print(f"   {l['s']:7.2f}  {l['t']}")
        if precedent is not None:
            pareil = [l["t"] for l in r["lignes"]] == [l["t"] for l in precedent]
            print(f"\n  Paroles identiques à l'essai précédent : {'oui' if pareil else 'NON'}")
        precedent = r["lignes"]


# Piano et guitare sur un fichier du PC, sans toucher à la base (≈ 1 centime) :
#   py -m modal run levilab_modal.py::essai_detail --fichier chant.mp3 --pistes dossier
#   ou sur un chant de la bibliothèque (lecture seule) : ... ::essai_detail --titre "You Say" --pistes dossier
@app.local_entrypoint()
def essai_detail(fichier: str = "chant.mp3", pistes: str = "", titre: str = ""):
    data = None if titre else pathlib.Path(fichier).read_bytes()
    t0 = time.time()
    r = Separateur().tester_detail.remote(data, bool(pistes), titre or None)
    fichier = titre or fichier
    if pistes:
        pathlib.Path(pistes).mkdir(parents=True, exist_ok=True)
        for k, v in r["pistes"].items():
            (pathlib.Path(pistes) / f"{k}.m4a").write_bytes(v)
    print(f"Chant : {fichier} · {r['duree']:.0f} s")
    print(f"  chargement du modèle (au démarrage du serveur) : {r['chargement']:.1f} s")
    for k, v in r["t"].items():
        print(f"  {k:12s} {v:6.1f} s")
    print(f"  attente vue du PC : {time.time() - t0:.1f} s · coût ≈ {r['t']['total'] * T4_PAR_SECONDE * 100:.2f} centime(s) (hors démarrage)")
    print("  part dans le chant : " + ", ".join(f"{k} {v * 100:.0f} %" for k, v in r["part"].items()))
    print("  pistes : " + ", ".join(f"{k} {v / 1e6:.1f} Mo" for k, v in r["tailles"].items()))


# Diagnostic d'un chant de la bibliothèque :
#   py -m modal run levilab_modal.py::diag --chemin <owner>/<chant>/original.mp3 --langue ht --sortie diag.json
@app.local_entrypoint()
def diag(chemin: str, langue: str = "", sortie: str = "diag.json"):
    import json

    d = json.loads(Analyseur().diagnostiquer.remote(chemin, langue or None))
    pathlib.Path(sortie).write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    segs = d.get("segments", [])
    print(f"langue {d['langue']} · voix active {d['actif_moyen'] * 100:.0f} % du temps · {len(d['zones'])} zones · "
          f"{len(segs)} segments Whisper, {sum(1 for s in segs if not s['rejet'])} gardés · {len(d['lignes'])} lignes")
    print(f"sans filtre : {len(d['sans_filtre'])} segments · rapport complet : {sortie}")


# Paroles d'un chant de la bibliothèque avec le vrai moteur, sans rien écrire (créole : Omnilingual sur L4) :
#   py -m modal run levilab_modal.py::essai_paroles --titre bokou --langue ht --sortie paroles.json
@app.local_entrypoint()
def essai_paroles(titre: str, langue: str = "", sortie: str = "paroles.json", creole_mode: str = "groupes"):
    import json

    t0 = time.time()
    r = Analyseur().tester_titre.remote(titre, langue or None, creole_mode)
    pathlib.Path(sortie).write_text(json.dumps({k: r[k] for k in ("lignes", "langue", "moteur", "t", "duree")}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{titre} · {r['duree']:.0f} s · langue {r['langue']} · moteur {r['moteur']} · {len(r['lignes'])} lignes · vu du PC {time.time() - t0:.0f} s")
    for k, v in r["t"].items():
        print(f"  {k:12s} {v:6.1f} s")
    cout = r["t"]["total"] * T4_PAR_SECONDE + r["t"].get("l4", 0) * L4_PAR_SECONDE
    print(f"  coût ≈ {cout * 100:.2f} centime(s) (hors démarrage des serveurs)")
    for l in r["lignes"]:
        print(f"   {l['s']:7.2f}  {l['t']}")
