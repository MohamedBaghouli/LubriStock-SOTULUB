import json
import os
from pathlib import Path
from threading import Lock
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from model import entrainer


class Entree(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    libre: float = Field(gt=0)
    net: float = Field(gt=0)
    attendu: float = Field(ge=0)
    arrivee: int = Field(ge=1, le=31)
    frequence: int = Field(ge=1, le=30)


class Observation(Entree):
    periode: int = Field(ge=0, le=23)
    cible: int = Field(ge=0, le=2)


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
verrou = Lock()
fichier = Path(os.environ.get("ML_DATA", "/data" if Path("/data").is_dir() else ".local")) / "apprentissage.json"
# État non exécutable. Le même arbre est reconstruit au redémarrage.
modele = entrainer(**json.loads(fichier.read_text())) if fichier.exists() else entrainer([])


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/predire")
def predire(lignes: list[Entree]):
    courant = modele
    return dict(source=courant.rapport["source"], date=courant.rapport["date"],
                resultats=courant.predire([x.model_dump() for x in lignes]))


@app.get("/performance")
def performance():
    courant = modele
    return dict(**courant.rapport, arbre=courant.dessiner())


@app.post("/entrainer")
def actualiser(lignes: list[Observation]):
    global modele
    if not verrou.acquire(blocking=False):
        raise HTTPException(409)
    try:
        historique = [x.model_dump() for x in lignes]
        nouveau = entrainer(historique)
        if modele.rapport["source"] == "depot" and nouveau.rapport["source"] != "depot":
            raise HTTPException(422)
        fichier.parent.mkdir(parents=True, exist_ok=True)
        tmp = fichier.with_suffix(".tmp")
        tmp.write_text(json.dumps(dict(historique=historique, date=nouveau.rapport["date"])))
        tmp.replace(fichier)
        modele = nouveau
        return nouveau.rapport
    finally:
        verrou.release()
