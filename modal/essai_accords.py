# LéviLab : banc d'essai des accords. N'écrit rien dans Supabase : lit les audios, analyse avec le vrai moteur, rend un JSON.
#     py -m modal run essai_accords.py --sortie essai.json                       (tous les chants de la bibliothèque)
#     py -m modal run essai_accords.py --sortie essai.json --no-chants --fichiers a.wav,b.wav
import json
import pathlib

import levilab_modal as L
import modal

app = modal.App("levilab-essai")


@app.cls(image=L.gpu_image.add_local_python_source("levilab_modal"), gpu="T4", secrets=[L.secret], timeout=270, scaledown_window=30, max_containers=1)
class Essai:
    @modal.enter()
    def charger(self):
        self.a = L.Analyseur._get_user_cls()()
        self.a.charger.raw_f(self.a) if hasattr(self.a.charger, "raw_f") else self.a.charger()

        L._zones_chantees = lambda *a: []  # pas de paroles ici : seuls les temps et les accords nous intéressent

    def _un(self, audio):
        r = self.a._analyser(audio)
        return {"duree": r["duree"], "grille": r["grille"], "lignes": r["lignes"], "langue": r["langue"], "t": {k: round(v, 1) for k, v in r["t"].items()}}

    @modal.method()
    def fichier(self, audio: bytes):
        return json.dumps(self._un(audio))

    @modal.method()
    def bibliotheque(self):
        import httpx

        url, h = L._sb()
        res = {}
        for r in httpx.get(f"{url}/rest/v1/chants", params={"select": "id,audio_path,detail,ia"}, headers=h, timeout=60).json():
            a = httpx.get(f"{url}/storage/v1/object/audio/{r['audio_path']}", headers=h, timeout=120)
            a.raise_for_status()
            d = r["detail"]
            res[r["id"]] = {"titre": d["title"], "ancien": {k: d.get(k) for k in ("beats", "chords", "keys", "down", "bpm", "bpb")},
                            "paroles": (r.get("ia") or {}).get("paroles"), "nouveau": self._un(a.content)}
            print(r["id"], res[r["id"]]["nouveau"]["t"], flush=True)
        return json.dumps(res)


@app.local_entrypoint()
def main(sortie: str = "essai.json", fichiers: str = "", chants: bool = True):
    e, res = Essai(), {}
    for f in [x for x in fichiers.split(",") if x]:
        res[pathlib.Path(f).stem] = json.loads(e.fichier.remote(pathlib.Path(f).read_bytes()))
        print(f, res[pathlib.Path(f).stem]["t"])
    if chants:
        res["chants"] = json.loads(e.bibliotheque.remote())
    pathlib.Path(sortie).write_text(json.dumps(res, ensure_ascii=False), encoding="utf-8")
    print("écrit :", sortie)
