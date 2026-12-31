"""Garde les annonces utiles de data/offres/annonces.json et enregistre leur première photo.

    python scripts/offres/preparer.py

Écrit data/offres/retenues.json et data/offres/photos/<clé>.jpg. Reprenable : une photo déjà là n'est pas relue.
Les photos et descriptions des corpus data/annonces et data/annonces-vinted servent avant toute lecture en ligne.
"""

import json
import sqlite3
import sys
import time

from collecter import RACINE, SORTIE
from curl_cffi import requests
from PIL import Image, UnidentifiedImageError
from pertinence import Pertinence, type_article

DONNEES = RACINE / "data"
RETENUES = DONNEES / "offres" / "retenues.json"
PHOTOS = DONNEES / "offres" / "photos"
HAUTEUR_MAX = 1000


def noms_de_cartes():
    base = sqlite3.connect(f"file:{(DONNEES / 'collection.db').as_posix()}?mode=ro", uri=True)
    lignes = base.execute("select name, subname, displayName from Card union select localizedName, null, null from Printing").fetchall()
    base.close()
    return [nom for ligne in lignes for nom in ligne if nom]


def fiche_locale(a):
    """Description et détails d'une annonce déjà ouverte par les outils vinted.py et leboncoin.py."""
    dossier = DONNEES / ("annonces-vinted" if a["source"] == "vinted" else "annonces") / a["cle"][1:]
    fichier = dossier / "annonce.json"
    return (json.loads(fichier.read_text(encoding="utf-8")) if fichier.exists() else {}), dossier


def enregistrer(image, cible):
    image = image.convert("RGB")
    image.thumbnail((HAUTEUR_MAX, HAUTEUR_MAX))
    image.save(cible, quality=85)


def photo_locale(a, dossier):
    if a["source"] == "vinted":
        vignette = DONNEES / "annonces-vinted" / "vignettes" / f"{a['cle'][1:]}.webp"
        return vignette if vignette.exists() else None
    return next(iter(sorted(dossier.glob("photo-*"))), None)


def telecharger(annonces):
    PHOTOS.mkdir(parents=True, exist_ok=True)
    bloques = set()
    with requests.Session(impersonate="chrome") as session:
        for n, a in enumerate(annonces, 1):
            cible = PHOTOS / f"{a['cle']}.jpg"
            if cible.exists() or not a["photo"] or a["source"] in bloques:
                continue
            locale = photo_locale(a, fiche_locale(a)[1])
            if locale:
                with Image.open(locale) as image:
                    enregistrer(image, cible)
                continue
            reponse = session.get(a["photo"], timeout=25)
            time.sleep(0.2)
            if reponse.status_code in (401, 403, 429):
                print(f"{a['source']} refuse les photos (HTTP {reponse.status_code}) : relancer plus tard.", file=sys.stderr)
                bloques.add(a["source"])
                continue
            if reponse.status_code != 200:
                print(f"photo absente {a['cle']} (HTTP {reponse.status_code})", file=sys.stderr)
                continue
            brut = cible.with_suffix(".tmp")
            brut.write_bytes(reponse.content)
            try:
                with Image.open(brut) as image:
                    enregistrer(image, cible)
            except UnidentifiedImageError:
                print(f"photo illisible {a['cle']}", file=sys.stderr)
            brut.unlink()
            if n % 200 == 0:
                print(f"  {n}/{len(annonces)}", file=sys.stderr)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    releve = json.loads(SORTIE.read_text(encoding="utf-8"))
    pertinence = Pertinence(noms_de_cartes())
    retenues = []
    for a in releve["annonces"]:
        if a.get("disparue") or a.get("statut") == "sold" or a["prix"] is None:
            continue
        description = fiche_locale(a)[0].get("description") or ""
        if pertinence.garde(a, description):
            retenues.append({**a, "description": description, "type": type_article(a, pertinence)})
    RETENUES.write_text(json.dumps({"releves": releve["releves"], "annonces": retenues}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(retenues)} annonces retenues sur {len(releve['annonces'])}")
    telecharger(retenues)
    print(f"{sum((PHOTOS / (a['cle'] + '.jpg')).exists() for a in retenues)} photos")


if __name__ == "__main__":
    main()
