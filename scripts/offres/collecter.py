"""Réunit les annonces Cyberpunk TCG (cartes et scellé) de Vinted et de Leboncoin dans data/offres/annonces.json.

    python scripts/offres/collecter.py [--source vinted|leboncoin]

Plusieurs recherches par site, dédoublonnées, puis filtrées par `pertinence.py`. Vinted ne montre que 960 annonces
par recherche : la recherche large est découpée en tranches de prix. Lecture lente ; un refus (403, 429) arrête le
site concerné sans nouvel essai, et ce qui est déjà lu est gardé. Usage personnel et local, jamais appelé par le site.
"""

import argparse
import html
import json
import os
import re
import sys
import time
from datetime import datetime
from pathlib import Path
from urllib.parse import urlencode

RACINE = Path(os.environ.get("OFFRES_RACINE", Path(__file__).resolve().parents[2]))
SCRIPTS = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(SCRIPTS / "vinted"), str(SCRIPTS / "leboncoin")]

import leboncoin  # noqa: E402
import vinted  # noqa: E402
from curl_cffi import requests  # noqa: E402

SORTIE = RACINE / "data" / "offres" / "annonces.json"
PAUSE = 1.5

# (texte, catégorie, prix minimum, prix maximum). Les tranches se touchent : le dédoublonnage s'en charge.
TRANCHES = [(None, 1), (1.01, 2), (2.01, 4), (4.01, 7), (7.01, 12), (12.01, 25), (25.01, 60), (60.01, 150), (150.01, None)]
RECHERCHES_VINTED = [("cyberpunk", vinted.CATEGORIE_CARTES, bas, haut) for bas, haut in TRANCHES] + [
    ("cyberpunk tcg", None, 20, None),
    ("cyberpunk display", None, None, None),
    ("cyberpunk booster", None, None, None),
    ("cyberpunk starter deck", None, None, None),
    ("cyberpunk trading card game", None, None, None),
    ("welcome to night city", None, None, None),
    ("night city brawl", None, None, None),
    ("cyber punk tcg", None, None, None),
    ("cyberpunk jcc", None, None, None),
    ("weirdco cyberpunk", None, None, None),
]
RECHERCHES_LBC = [
    "cyberpunk tcg",
    "cyberpunk carte",
    "cyberpunk cartes à collectionner",
    "cyberpunk display",
    "cyberpunk booster",
    "cyberpunk starter deck",
    "cyberpunk jcc",
    "cyber punk tcg",
    "welcome to night city",
    "night city brawl",
    "cyberpunk prerelease kit",
    "cyberpunk iconic",
]

CHAMPS_VINTED = {
    "favoris": re.compile(r'\\"favouriteCount\\":(\d+)'),
    "etat": re.compile(r'\\"secondLine\\":\\"(.*?)\\"'),
    "marque": re.compile(r'\\"firstLine\\":\\"(.*?)\\"'),
}
ETATS_VINTED = {
    "New with tags": "Neuf avec étiquette",
    "New without tags": "Neuf sans étiquette",
    "Very good": "Très bon état",
    "Good": "Bon état",
    "Satisfactory": "Satisfaisant",
}


def texte_du_flux(brut):
    """Les titres du flux Vinted gardent des échappements JSON (\\u0026, \\\\\\")."""
    propre = re.sub(r"\\+u([0-9a-fA-F]{4})", lambda m: chr(int(m[1], 16)), brut)
    return html.unescape(propre.replace("\\", "")).strip()


def page_vinted(session, texte, categorie, bas, haut, page):
    bornes = "".join(f"&{nom}={v}" for nom, v in (("price_from", bas), ("price_to", haut)) if v is not None)
    contenu = vinted.lire(session, vinted.url_recherche(texte, categorie, page) + bornes)
    en_plus = {}
    for segment in contenu.split(vinted.MARQUEUR)[1:]:
        if numero := vinted.CH["id"].match(segment):
            en_plus[int(numero[1])] = {nom: m[1] for nom, motif in CHAMPS_VINTED.items() if (m := motif.search(segment))}
    annonces = []
    for a in vinted.articles_de_page(contenu):
        plus = en_plus.get(a["id"], {})
        annonces.append({
            "cle": f"v{a['id']}",
            "source": "vinted",
            "titre": texte_du_flux(a["titre"] or ""),
            "prix": a["prix"],
            "devise": a["devise"],
            "total": a["total"],
            "url": a["url"],
            "photo": a["vignette"] or (a["photos"][0] if a["photos"] else None),
            "photo_grande": a["photos"][0] if a["photos"] else None,
            "pro": bool(a["pro"]),
            "favoris": int(plus.get("favoris", 0)),
            "etat": ETATS_VINTED.get(plus.get("etat"), plus.get("etat")),
            "marque": plus.get("marque"),
            "categorie": "Cartes à collectionner" if categorie else None,
        })
    pages = vinted.TOTAL_PAGES.search(contenu)
    return annonces, int(pages[1]) if pages else 1


def annonce_lbc(a):
    """Le vendeur (nom, photo, numéro) est laissé de côté : donnée personnelle inutile ici."""
    details = {d["key"]: d.get("value_label") or d.get("value") for d in a["attributes"]}
    codes = {d["key"]: d.get("value") for d in a["attributes"]}
    lieu = a.get("location", {})
    images = a["images"]
    centimes = a.get("price_cents")
    note = codes.get("rating_score")
    return {
        "cle": f"l{a['list_id']}",
        "source": "leboncoin",
        "titre": a["subject"].strip(),
        "prix": None if centimes is None else centimes / 100,
        "devise": "EUR",
        "total": None if centimes is None else (centimes + (a.get("buyer_fee") or {}).get("amount", 0)) / 100,
        "url": a["url"],
        "photo": (images.get("urls_large") or images.get("urls") or [None])[0],
        "photos": images.get("nb_images", 0),
        "pro": a.get("owner", {}).get("type") == "pro",
        "ville": lieu.get("city_label") or lieu.get("city"),
        "departement": lieu.get("department_name"),
        "date": a["first_publication_date"],
        "etat": details.get("condition"),
        "emballage": details.get("leisure_collection_packaging"),
        "produit": details.get("leisure_collection_product"),
        "categorie": a["category_name"],
        "livraison": codes.get("shippable") == "true",
        "negociable": codes.get("negotiation_cta_visible") == "true",
        "baisse": details.get("old_price"),
        "note_vendeur": round(float(note) * 5, 1) if note else None,
        "avis_vendeur": int(codes["rating_count"]) if codes.get("rating_count") else None,
        "statut": codes.get("transaction_status"),
    }


def page_lbc(session, texte, page):
    adresse = f"{leboncoin.SITE}/recherche?{urlencode({'text': texte, 'sort': 'time', 'order': 'desc', 'page': page})}"
    lu = leboncoin.donnees(leboncoin.lire(session, adresse).text)["searchData"]
    return [annonce_lbc(a) for a in lu.get("ads", [])], lu["max_pages"]


def parcourir(nom, recherches, lire_page):
    """Toutes les pages de chaque recherche ; rend les annonces et si tout a été lu."""
    trouvees = {}
    for recherche in recherches:
        page, pages, avant = 1, 1, len(trouvees)
        while page <= pages:
            try:
                annonces, pages = lire_page(recherche, page)
            except SystemExit as refus:
                print(f"{nom} : {refus}", file=sys.stderr)
                return trouvees, False
            for a in annonces:
                trouvees.setdefault(a["cle"], a)
            page += 1
            time.sleep(PAUSE)
        print(f"{nom} {recherche} : {pages} pages, +{len(trouvees) - avant}", file=sys.stderr)
    return trouvees, True


def main():
    options = argparse.ArgumentParser(description="Réunit les annonces Vinted et Leboncoin.")
    options.add_argument("--source", choices=["vinted", "leboncoin"], help="un seul site (l'autre garde son dernier relevé)")
    choix = options.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")

    maintenant = datetime.now().isoformat(timespec="seconds")
    ancien = json.loads(SORTIE.read_text(encoding="utf-8")) if SORTIE.exists() else {"releves": {}, "annonces": []}
    connues = {a["cle"]: a for a in ancien["annonces"]}
    releves = ancien["releves"]
    toutes = dict(connues)

    def fusionner(source, trouvees, complet):
        for cle, a in trouvees.items():
            vieille = connues.get(cle)
            a["vue_le"] = vieille["vue_le"] if vieille else maintenant
            # Prix d'avant : une baisse est un signe que le vendeur veut conclure.
            if vieille and vieille["prix"] != a["prix"]:
                a["prix_avant"] = vieille["prix"]
            elif vieille and "prix_avant" in vieille:
                a["prix_avant"] = vieille["prix_avant"]
            toutes[cle] = a
        if complet:
            # Absente d'un relevé complet : vendue ou retirée.
            for cle, a in connues.items():
                if a["source"] == source and cle not in trouvees:
                    toutes[cle] = {**a, "disparue": a.get("disparue", maintenant)}
        releves[source] = {"date": maintenant, "complet": complet, "lues": len(trouvees)}

    if choix.source != "vinted":
        with requests.Session(impersonate="safari") as session:
            fusionner("leboncoin", *parcourir("leboncoin", RECHERCHES_LBC, lambda r, p: page_lbc(session, r, p)))
    if choix.source != "leboncoin":
        with vinted.session_prete() as session:
            fusionner("vinted", *parcourir("vinted", RECHERCHES_VINTED, lambda r, p: page_vinted(session, *r, p)))

    SORTIE.parent.mkdir(parents=True, exist_ok=True)
    SORTIE.write_text(json.dumps({"releves": releves, "annonces": list(toutes.values())}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(releves, ensure_ascii=False))


if __name__ == "__main__":
    main()
