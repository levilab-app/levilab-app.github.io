# LéviLab : banc de qualité, en lecture seule (n'écrit rien dans Supabase).
#   1. Séparation : htdemucs (actuel) contre BS-RoFormer SW, avec le vrai moteur (temps, accords, paroles Whisper).
#   2. Créole : Whisper turbo, Whisper large-v3 et Omnilingual ASR (Meta) sur la voix de « Mèsi bokou ».
#     py -m modal run essai_qualite.py --sortie ../notes/essai-qualite
import json
import pathlib
import time

import modal

# copiés de levilab_modal.py : pendant la construction des images, ce module n'est pas encore disponible
LV_CHORDIA = "lv-chordia @ git+https://github.com/openmirlab/lv-chordia.git@d8ab9ac99bce081bb79065d717f96e2c3b2099c8"
BSR = "bs-roformer-infer @ git+https://github.com/openmirlab/bs-roformer-infer.git@e3ad851fb24333ae36ae4bfd5ec327dbbf764bea"
BSR_DIR = "/modeles/bsr"
secret = modal.Secret.from_name("levilab-supabase")

app = modal.App("levilab-essai-qualite")


def _modeles_analyse():
    import librosa
    import numpy as np
    import whisper
    from beat_this.inference import load_model
    from demucs.pretrained import get_model
    from lv_chordia.chord_recognition import load_ensemble

    get_model("htdemucs")
    whisper.load_model("turbo", device="cpu", download_root="/modeles/whisper")
    whisper.load_model("large-v3", device="cpu", download_root="/modeles/whisper")
    load_model("final0", device="cpu")
    load_ensemble(False)
    abs(librosa.hybrid_cqt(np.sin(np.arange(22050 * 5) / 20).astype(np.float32), sr=22050, bins_per_octave=36,
                           fmin=librosa.note_to_hz("F#0"), n_bins=288, tuning=None, hop_length=512))


def _modele_bsr():
    from bs_roformer import DEFAULT_MODEL, ensure_model_assets

    ensure_model_assets(DEFAULT_MODEL, models_dir=BSR_DIR)


image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "git")
    .pip_install("torch==2.13.0", "torchaudio", "demucs==4.1.0", "openai-whisper==20250625", "beat-this==1.1.0", "tqdm",
                 LV_CHORDIA, "httpx==0.27.2", BSR)
    .env({"TORCH_HOME": "/modeles/torch", "NUMBA_CACHE_DIR": "/modeles/numba", "NUMBA_CPU_NAME": "generic"})
    .run_function(_modeles_analyse)
    .run_function(_modele_bsr)
    .add_local_python_source("grille", "levilab_modal")
)

omni_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "libsndfile1")
    .pip_install("torch==2.8.0", "torchaudio==2.8.0", "omnilingual-asr==0.2.0", "numpy==1.26.4", "pyarrow==20.0.0")  # fairseq2 0.6 exige torch 2.8 ; torchaudio récent (CUDA 13) plante
    .add_local_python_source("levilab_modal")
)


def _lire_chant(titre):
    import httpx

    import levilab_modal as L

    url, h = L._sb()
    r = httpx.get(f"{url}/rest/v1/chants", params={"select": "id,audio_path,detail->>title"}, headers=h, timeout=60)
    r.raise_for_status()
    vus = [c for c in r.json() if titre.lower() in (c.get("title") or "").lower() and c.get("audio_path")]
    if len(vus) != 1:
        raise ValueError(f"{len(vus)} chant(s) pour « {titre} »")
    a = httpx.get(f"{url}/storage/v1/object/audio/{vus[0]['audio_path']}", headers=h, timeout=120)
    a.raise_for_status()
    return a.content


@app.cls(image=image, gpu="T4", secrets=[secret], timeout=1800, scaledown_window=30, max_containers=1)
class Banc:
    @modal.enter()
    def charger(self):
        import torch
        import whisper
        import yaml
        from bs_roformer import DEFAULT_MODEL, ensure_model_assets, get_model_from_config
        from bs_roformer.inference import SafeLoaderWithTuple
        from bs_roformer.utils import load_checkpoint_state
        from ml_collections import ConfigDict

        import levilab_modal as L

        self.a = L.Analyseur._get_user_cls()()
        self.a.charger.raw_f(self.a) if hasattr(self.a.charger, "raw_f") else self.a.charger()
        self.turbo = self.a.whisper
        self.large = whisper.load_model("large-v3", device="cuda", download_root="/modeles/whisper")
        ckpt, cfg = ensure_model_assets(DEFAULT_MODEL, models_dir=BSR_DIR, download_missing=False)
        with open(cfg) as f:
            self.cfg = ConfigDict(yaml.load(f, Loader=SafeLoaderWithTuple))
        m = get_model_from_config("bs_roformer", self.cfg)
        m.load_state_dict(load_checkpoint_state(ckpt, map_location="cpu"))
        self.bsr = m.cuda().eval()
        torch.backends.cudnn.benchmark = True

    def _avec(self, audio, langue, separation, whisper_modele):
        """Le vrai moteur (_analyser), en remplaçant seulement la séparation et/ou le modèle Whisper."""
        import demucs.apply
        import numpy as np
        import torch
        from bs_roformer.utils import demix_track

        vrai_apply, vrai_demucs = demucs.apply.apply_model, self.a.demucs
        if separation == "sw":
            bsr, cfg = self.bsr, self.cfg

            class Faux:
                sources = ["drums", "bass", "other", "vocals"]

            def apply_sw(_m, x, **_k):
                # x = mélange normalisé (comme pour htdemucs) ; BS-RoFormer travaille sur le niveau d'origine
                wav = self._wav
                moy, ecart = wav.mean(0).mean(), wav.mean(0).std() + 1e-8
                out, _ = demix_track(cfg, bsr, wav, "cuda")
                autres = out["other"] + out["guitar"] + out["piano"]  # même contenu que « other » de htdemucs
                pile = np.stack([out["drums"], out["bass"], autres, out["vocals"]])
                return ((torch.from_numpy(pile.astype(np.float32)) - moy) / ecart)[None].cuda()

            demucs.apply.apply_model, self.a.demucs = apply_sw, Faux()
        self.a.whisper = whisper_modele
        try:
            import subprocess

            self._wav = None
            if separation == "sw":
                with open("/tmp/entree_sw", "wb") as f:
                    f.write(audio)
                brut = subprocess.run(["ffmpeg", "-v", "error", "-i", "/tmp/entree_sw", "-f", "f32le", "-ac", "2", "-ar", "44100", "-"],
                                      capture_output=True, check=True).stdout
                self._wav = torch.from_numpy(np.frombuffer(brut, dtype=np.float32).copy().reshape(-1, 2).T)
            r = self.a._analyser(audio, langue)
        finally:
            demucs.apply.apply_model, self.a.demucs, self.a.whisper = vrai_apply, vrai_demucs, self.turbo
        g = r["grille"] or {}
        return {"grille": {k: g.get(k) for k in ("bpm", "bpb", "down", "beats", "chords", "keys", "key")},
                "lignes": r["lignes"], "langue": r["langue"], "t": {k: round(v, 1) for k, v in r["t"].items()},
                "voix": r["pistes"]["voix"]}

    @modal.method()
    def chant(self, titre: str, langue: str = "", large: bool = False):
        audio = _lire_chant(titre)
        res = {}
        for nom, sep, wm in (("htdemucs", "htdemucs", self.turbo), ("sw", "sw", self.turbo)) + ((("sw_large", "sw", self.large),) if large else ()):
            t0 = time.time()
            res[nom] = self._avec(audio, langue or None, sep, wm)
            res[nom]["secondes"] = round(time.time() - t0, 1)
            print(titre, nom, res[nom]["t"], flush=True)
        return res


@app.cls(image=omni_image, gpu="L4", timeout=1800, scaledown_window=30, max_containers=1)
class Omni:
    @modal.method()
    def transcrire(self, voix_m4a: bytes, lang: str = "hat_Latn"):
        import subprocess

        import numpy as np
        from omnilingual_asr.models.inference.pipeline import ASRInferencePipeline

        import levilab_modal as L

        t0 = time.time()
        pipe = ASRInferencePipeline(model_card="omniASR_LLM_Unlimited_7B_v2")
        charge = time.time() - t0
        pathlib.Path("/tmp/v.m4a").write_bytes(voix_m4a)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "/tmp/v.m4a", "-ac", "1", "-ar", "16000", "/tmp/v.wav"], check=True)
        t1 = time.time()
        entier = pipe.transcribe(["/tmp/v.wav"], lang=[lang], batch_size=1)[0]
        t_entier = time.time() - t1
        # passages chantés (mêmes zones que pour Whisper), coupés à 30 s : des lignes avec leur temps
        v16 = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", "/tmp/v.wav", "-f", "f32le", "-"], capture_output=True, check=True).stdout,
                            dtype=np.float32).copy()
        actif, pas = L._activite_voix(v16)
        zones = []
        for a, b in L._zones_chantees(actif, pas, len(v16) / 16000):
            while b - a > 30:
                zones.append((a, a + 30)); a += 30
            zones.append((a, b))
        lignes = []
        for i, (a, b) in enumerate(zones):
            f = f"/tmp/z{i}.wav"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(a), "-t", str(b - a), "-i", "/tmp/v.wav", f], check=True)
            lignes.append({"s": round(a, 2), "e": round(b, 2), "t": pipe.transcribe([f], lang=[lang], batch_size=1)[0]})
        return {"entier": entier, "lignes": lignes, "chargement": round(charge, 1), "secondes_entier": round(t_entier, 1),
                "secondes_total": round(time.time() - t0, 1)}


@app.local_entrypoint()
def main(sortie: str = "../notes/essai-qualite", omni: bool = True, banc: bool = True):
    import levilab_modal as L

    d = pathlib.Path(sortie); d.mkdir(parents=True, exist_ok=True)
    b, tout, t0 = Banc(), {}, time.time()
    if not banc:  # --no-banc : reprend les résultats déjà écrits, seulement Omnilingual
        tout = json.loads((d / "resultats.json").read_text(encoding="utf-8"))
    for titre, langue, large in (("You Say", "", False), ("bokou", "ht", True), ("Mwen Lage", "", False)) if banc else ():
        r = b.chant.remote(titre, langue, large)
        for nom, x in r.items():
            (d / f"{titre.replace(' ', '-')}-voix-{nom}.m4a").write_bytes(x.pop("voix"))
        tout[titre] = r
        (d / "resultats.json").write_text(json.dumps(tout, ensure_ascii=False), encoding="utf-8")
    t_banc = time.time() - t0
    print(f"banc (T4) : {t_banc:.0f} s vu du PC, ≈ {t_banc * L.T4_PAR_SECONDE * 100:.1f} centimes au plus")
    if omni:
        t1 = time.time()
        voix = (d / "bokou-voix-sw.m4a").read_bytes()
        tout["omni"] = Omni().transcrire.remote(voix, "hat_Latn")
        print(f"Omnilingual (L4) : {time.time() - t1:.0f} s vu du PC, ≈ {(time.time() - t1) * 0.000222 * 100:.1f} centimes au plus")
        (d / "resultats.json").write_text(json.dumps(tout, ensure_ascii=False), encoding="utf-8")
    print("écrit :", d / "resultats.json")
