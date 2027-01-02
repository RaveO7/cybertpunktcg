"""Complète le corpus d'entraînement : photos en grand, titre et description des annonces retenues.

    python scripts/offres/corpus.py [--source vinted|leboncoin] [--fiches 25]

Leboncoin : chaque annonce pas encore ouverte -> data/annonces/<id>/. Vinted : première photo en grand de toutes les
annonces, puis un petit lot de fiches (description et toutes les photos), car Vinted limite fortement leur lecture
-> data/annonces-vinted/<id>/. Un refus (403, 429) arrête le site concerné sans nouvel essai ; la prochaine
exécution reprend là. Usage personnel et local, jamais appelé par le site.
"""

import argparse
import json
import sys
import time

from collecter import RACINE, leboncoin, requests, vinted

RETENUES = RACINE / "data" / "offres" / "retenues.json"
CORPUS_LBC = RACINE / "data" / "annonces"
CORPUS_VINTED = RACINE / "data" / "annonces-vinted"
PAUSE_LBC = 3
PAUSE_PHOTO = 0.3


def ouvrir(annonces, pause, lire):
    """Ouvre les annonces l'une après l'autre ; rend le nombre de lues et le refus qui a arrêté la lecture."""
    lues = 0
    for n, a in enumerate(annonces, 1):
        if n > 1:
            time.sleep(pause)
        try:
            lire(a)
        except (leboncoin.Introuvable, vinted.Introuvable):
            print(f"{a['cle']} : vendue ou retirée", file=sys.stderr)
            continue
        except SystemExit as refus:
            return lues, str(refus)
        lues += 1
        if n % 100 == 0:
            print(f"  {n}/{len(annonces)}", file=sys.stderr)
    return lues, None


def completer_leboncoin(annonces):
    manquantes = [a for a in annonces if not (CORPUS_LBC / a["cle"][1:] / "annonce.json").exists()]
    with requests.Session(impersonate="safari") as session:
        lues, refus = ouvrir(manquantes, PAUSE_LBC, lambda a: leboncoin.lire_annonce(session, a["url"], CORPUS_LBC / a["cle"][1:]))
    return {"manquantes": len(manquantes), "lues": lues, "refus": refus}


def fiche_vinted(a):
    fichier = CORPUS_VINTED / a["cle"][1:] / "annonce.json"
    return json.loads(fichier.read_text(encoding="utf-8")) if fichier.exists() else None


def lire_fiche_vinted(session, a):
    numero = a["cle"][1:]
    dossier = CORPUS_VINTED / numero
    page = vinted.lire(session, a["url"])
    photos = vinted.photos_de_fiche(page, numero)
    vinted.enregistrer_photos(session, photos, dossier)
    fiche = {
        "id": int(numero),
        **{nom: a[nom] for nom in ("titre", "prix", "devise", "total", "pro", "url")},
        "photos": photos,
        "description": vinted.description_de_fiche(page),
        "photos_completes": True,
    }
    (dossier / "annonce.json").write_text(json.dumps(fiche, ensure_ascii=False, indent=1), encoding="utf-8")


def completer_vinted(annonces, nombre_de_fiches):
    sans_photo = [a for a in annonces if a.get("photo_grande") and not any((CORPUS_VINTED / a["cle"][1:]).glob("photo-*"))]
    fiches = {a["cle"]: fiche_vinted(a) for a in annonces}
    a_ouvrir = [a for a in annonces if not (fiches[a["cle"]] or {}).get("photos_completes")]
    # Sans description d'abord, puis les plus récentes : les anciennes risquent moins d'apporter du nouveau.
    a_ouvrir.sort(key=lambda a: (fiches[a["cle"]] is not None, -int(a["cle"][1:])))
    with vinted.session_prete() as session:
        photos, refus_photos = ouvrir(
            sans_photo, PAUSE_PHOTO, lambda a: vinted.enregistrer_photos(session, [a["photo_grande"]], CORPUS_VINTED / a["cle"][1:])
        )
        lues, refus = (0, refus_photos) if refus_photos else ouvrir(a_ouvrir[:nombre_de_fiches], vinted.PAUSE_FICHE, lambda a: lire_fiche_vinted(session, a))
    return {
        "photos": {"manquantes": len(sans_photo), "enregistrees": photos, "refus": refus_photos},
        "fiches": {"manquantes": len(a_ouvrir), "lues": lues, "refus": refus},
    }


def main():
    options = argparse.ArgumentParser(description="Complète le corpus d'entraînement des annonces retenues.")
    options.add_argument("--source", choices=["vinted", "leboncoin"], help="un seul site")
    options.add_argument("--fiches", type=int, default=25, help="fiches Vinted ouvertes au plus (défaut : 25)")
    choix = options.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")

    annonces = json.loads(RETENUES.read_text(encoding="utf-8"))["annonces"]
    bilan = {}
    if choix.source != "vinted":
        bilan["leboncoin"] = completer_leboncoin([a for a in annonces if a["source"] == "leboncoin"])
    if choix.source != "leboncoin":
        bilan["vinted"] = completer_vinted([a for a in annonces if a["source"] == "vinted"], choix.fiches)
    print(json.dumps(bilan, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
