# LéviLab : service d'analyse IA sur Modal
#
#   Séparation des pistes (Demucs htdemucs) + temps (Beat This) + accords (lv-chordia) + paroles (Whisper turbo) sur carte graphique T4.
#   Le site envoie seulement l'identifiant du chant ; ce service télécharge l'audio depuis Supabase,
#   l'analyse, dépose les pistes « voix » et « musique » dans le stockage et écrit les paroles dans la base.
#
#   Mise en ligne (depuis le dossier qui contient ce fichier) :
#       py -m modal deploy levilab_modal.py
#   Essai sur un fichier de ton PC, sans toucher à la base :
#       py -m modal run levilab_modal.py --fichier chant.mp3
#
#   Il faut d'abord créer dans Modal le secret « levilab-supabase » avec deux valeurs :
#       SUPABASE_URL          https://xxxx.supabase.co
#       SUPABASE_SERVICE_KEY  la clé secrète « service_role » (Supabase > Project Settings > API Keys)

import os
import pathlib
import re
import time

import modal

VERSION = "ia-1.4"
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

    def _analyser(self, audio: bytes, langue=None, etape=lambda e: None, diag=None):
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

        def encoder(pcm, canaux, debit, nom):
            chemin = f"/tmp/{nom}.m4a"
            subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", "44100", "-ac", str(canaux), "-i", "-",
                 "-c:a", "aac", "-b:a", debit, "-movflags", "+faststart", chemin],
                input=pcm, check=True,
            )
            return pathlib.Path(chemin).read_bytes()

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
        lignes, langue_trouvee = [], langue
        if zones and actif.mean() > 0.03:  # sinon : morceau instrumental, pas de paroles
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
        return {"duree": duree, "grille": g, "pistes": pistes, "lignes": lignes, "langue": langue_trouvee, "t": t}

    @modal.method()
    def lancer(self, chant_id: str, owner: str, audio_path: str, analyse_id=None, langue=None):
        import httpx

        debut = time.time()
        url, h = _sb()
        ia = {"etat": "en_cours", "etape": "telechargement", "version": VERSION, "debut": int(debut * 1000)}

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
            _maj_ia(chant_id, {
                "etat": "fini",
                "version": VERSION,
                "pistes": chemins,
                "grille": res["grille"],
                "paroles": res["lignes"],
                "langue": res["langue"],
                "duree": round(res["duree"], 2),
                "secondes": round(secondes, 1),
                "cout_centimes": round(secondes * T4_PAR_SECONDE * 100, 2),
                "fini": int(time.time() * 1000),
            })
            _maj_journal(analyse_id, "fini", secondes)
        except Exception as e:  # on remonte une erreur lisible au site
            msg = str(e) if isinstance(e, ValueError) else "L'analyse a échoué sur le serveur."
            print("ERREUR", chant_id, repr(e))
            try:
                _maj_ia(chant_id, {"etat": "erreur", "message": msg, "version": VERSION, "fini": int(time.time() * 1000)})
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

    @web.post("/analyse")
    def analyse(d: Demande, authorization: str = Header(default="")):
        url, h = _sb()
        jeton = authorization.removeprefix("Bearer ").strip()
        if not jeton:
            raise HTTPException(401, "Connecte-toi pour lancer une analyse.")
        if not re.fullmatch(r"[A-Za-z0-9_-]{4,40}", d.chant):
            raise HTTPException(400, "Chant inconnu.")
        langue = d.langue if d.langue in ("fr", "en", "es", "ht", "pt", "de", "it") else None

        with httpx.Client(timeout=20) as c:
            u = c.get(f"{url}/auth/v1/user", headers={"apikey": h["apikey"], "Authorization": f"Bearer {jeton}"})
            if u.status_code != 200:
                raise HTTPException(401, "Session expirée : reconnecte-toi.")
            user = u.json()
            uid, email = user["id"], (user.get("email") or "").lower()

            m = c.get(f"{url}/rest/v1/membres", params={"email": f"eq.{email}", "select": "role"}, headers=h).json()
            if not m:
                raise HTTPException(403, "Ton compte n'est pas encore membre de LéviLab.")
            admin = m[0]["role"] == "admin"

            rows = c.get(f"{url}/rest/v1/chants", params={"id": f"eq.{d.chant}", "select": "id,owner,audio_path,ia"}, headers=h).json()
            if not rows:
                raise HTTPException(404, "Ce chant n'est pas dans la bibliothèque.")
            chant = rows[0]
            if chant["owner"] != uid and not admin:
                raise HTTPException(403, "Seule la personne qui a ajouté ce chant peut lancer son analyse.")
            if not chant.get("audio_path"):
                raise HTTPException(400, "Ce chant n'a pas d'audio.")
            ia = chant.get("ia") or {}
            if ia.get("etat") in ("en_attente", "en_cours") and time.time() * 1000 - ia.get("debut", 0) < 15 * 60 * 1000:
                return {"ok": True, "deja": True}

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
                json={"user_id": uid, "chant_id": d.chant, "statut": "en_attente"},
            )
            j.raise_for_status()
            analyse_id = j.json()[0]["id"]

        _maj_ia(d.chant, {"etat": "en_attente", "version": VERSION, "debut": int(time.time() * 1000)})
        Analyseur().lancer.spawn(d.chant, chant["owner"], chant["audio_path"], analyse_id, langue)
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
