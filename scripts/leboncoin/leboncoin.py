"""Lit une recherche ou une annonce Leboncoin : texte en JSON, photos dans un dossier.

    python leboncoin.py "cyberpunk tcg" [--page 2]        annonces trouvées (sans description ni photos)
    python leboncoin.py https://www.leboncoin.fr/ad/…     annonce complète, photos enregistrées
    [--sortie dossier]                                    défaut : data/annonces/<numéro de l'annonce>

Usage personnel et local, à petit volume : jamais appelé par le site, qui respecte la protection anti-robots
(src/lib/listing/service.ts). Un refus arrête tout de suite : pas de nouvel essai ni d'autre identité.
Idée reprise de https://github.com/Belluxx/sharp-search (MIT) : se connecter comme Safari, sans navigateur.
"""

import argparse
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlencode, urlsplit

from curl_cffi import requests

SITE = "https://www.leboncoin.fr"
ANNONCES = Path(__file__).resolve().parents[2] / "data" / "annonces"
DONNEES = re.compile(r'<script[^>]*\bid="__NEXT_DATA__"[^>]*>(.*?)</script>', re.S)
EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif"}
PAUSE_PHOTOS = 0.5


class Introuvable(SystemExit):
    """Annonce supprimée ou vendue : on peut passer à la suivante, contrairement à un refus."""


def lire(session, adresse):
    reponse = session.get(adresse, timeout=20)
    if reponse.status_code in (401, 403, 429):
        sys.exit(f"Leboncoin refuse la lecture (HTTP {reponse.status_code}) : ne pas insister, réessayer plus tard.")
    if reponse.status_code in (404, 410):
        raise Introuvable("Page introuvable : annonce supprimée ou vendue.")
    if reponse.status_code != 200:
        sys.exit(f"Lecture impossible : HTTP {reponse.status_code}")
    return reponse


def donnees(html):
    """Données dont Leboncoin se sert pour afficher la page."""
    trouve = DONNEES.search(html)
    if not trouve:
        sys.exit("Page sans données d'annonce : Leboncoin a changé, ou montre un contrôle anti-robots.")
    return json.loads(trouve[1])["props"]["pageProps"]


def resume(annonce):
    """Ce qui sert à juger l'annonce. Le vendeur (`owner`) est laissé de côté : donnée personnelle inutile ici."""
    centimes = annonce.get("price_cents")
    lieu = annonce.get("location", {})
    return {
        "id": annonce["list_id"],
        "titre": annonce["subject"],
        "prix": None if centimes is None else centimes / 100,
        "ville": lieu.get("city_label") or lieu.get("city"),
        "date": annonce["first_publication_date"],
        "categorie": annonce["category_name"],
        "photos": annonce["images"].get("nb_images", 0),
        "url": annonce["url"],
    }


def lire_recherche(session, texte, page):
    adresse = f"{SITE}/recherche?{urlencode({'text': texte, 'page': page})}"
    resultats = donnees(lire(session, adresse).text)["searchData"]
    return {"total": resultats["total"], "page": page, "pages": resultats["max_pages"], "annonces": [resume(a) for a in resultats.get("ads", [])]}


def enregistrer_photos(session, adresses, dossier):
    dossier.mkdir(parents=True, exist_ok=True)
    # Une annonce relue peut avoir moins de photos qu'avant.
    for ancienne in dossier.glob("photo-*"):
        ancienne.unlink()
    fichiers = []
    for numero, adresse in enumerate(adresses, 1):
        if numero > 1:
            time.sleep(PAUSE_PHOTOS)
        photo = lire(session, adresse)
        extension = EXTENSIONS.get(photo.headers.get("content-type", "").split(";")[0])
        if not extension:
            sys.exit(f"Photo {numero} illisible : {photo.headers.get('content-type')}")
        fichier = dossier / f"photo-{numero:02}.{extension}"
        fichier.write_bytes(photo.content)
        fichiers.append(str(fichier))
    return fichiers


def lire_annonce(session, adresse, sortie):
    annonce = donnees(lire(session, adresse).text)["ad"]
    images = annonce["images"]
    dossier = sortie or ANNONCES / str(annonce["list_id"])
    lue = resume(annonce) | {
        "description": annonce["body"],
        "details": {a["key_label"]: a["value_label"] for a in annonce["attributes"] if a.get("key_label") and a.get("value_label")},
        "photos": enregistrer_photos(session, images.get("urls_large") or images.get("urls") or [], dossier),
    }
    (dossier / "annonce.json").write_text(json.dumps(lue, ensure_ascii=False, indent=1), encoding="utf-8")
    return lue


def main():
    options = argparse.ArgumentParser(description="Lit une recherche ou une annonce Leboncoin.")
    options.add_argument("demande", help="adresse d'une annonce, ou texte à chercher")
    options.add_argument("--page", type=int, default=1, help="page de résultats d'une recherche")
    options.add_argument("--sortie", type=Path, help="dossier des photos d'une annonce")
    choix = options.parse_args()
    # Sinon Windows abîme les accents et les « … » des messages.
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")

    with requests.Session(impersonate="safari") as session:
        if choix.demande.startswith(("http://", "https://")):
            adresse = urlsplit(choix.demande)
            if adresse.hostname != "www.leboncoin.fr" or not adresse.path.startswith("/ad/"):
                sys.exit(f"Adresse attendue : {SITE}/ad/…")
            lu = lire_annonce(session, f"{SITE}{adresse.path}", choix.sortie)
        else:
            lu = lire_recherche(session, choix.demande, choix.page)
    print(json.dumps(lu, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
