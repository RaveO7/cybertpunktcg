"""Assemble la page des annonces : data/offres/page/ (index.html, page.js, offres.json, planches de photos).

    python scripts/offres/page.py

À publier ensuite avec tous ses fichiers. La page garde favoris et notes dans sa propre base : la refaire ne les
efface pas, ils sont rattachés à la clé de l'annonce (« v… » Vinted, « l… » Leboncoin).
"""

import json
import re
import shutil
import sys
from datetime import datetime, timedelta
from pathlib import Path

from PIL import Image
from collecter import RACINE
from preparer import PHOTOS, RETENUES

SORTIE = RACINE / "data" / "offres" / "page"
MODELE = Path(__file__).with_name("page.html")
LARGEUR, HAUTEUR, COLONNES, RANGEES = 300, 400, 6, 8  # mêmes nombres dans page.js et page.html
RANG = ["affaire", "bon_prix", "a_verifier", "negocier", "marche", "lot_partiel", "sans_cote", "cher"]
# Vinted ne date pas ses résultats, mais numérote ses annonces dans l'ordre : deux relevés donnent le rythme.
REPERE_VINTED = (11381556535, datetime(2026, 12, 31, 11, 38))
VINTED_PAR_JOUR = 11_000_000


def date_annonce(a):
    """Date de publication ; estimée (et dite telle) pour Vinted sur dix jours, inconnue avant."""
    if a["source"] == "leboncoin":
        return a["date"][:16].replace(" ", "T"), False
    jours = (REPERE_VINTED[0] - int(a["cle"][1:])) / VINTED_PAR_JOUR
    if jours > 10:
        return None, False
    return (REPERE_VINTED[1] - timedelta(days=jours)).isoformat(timespec="minutes"), True


def edition(a, e):
    titre = a["titre"].lower()
    noms = " ".join(ligne["extension"] + " " + ligne["nom"] for ligne in e["lignes"][:1])
    for code, motif in (
        ("promo", r"Brawl|Showdown|Edgerunner Open|Judge|Promo|Pre-Release|Box Topper"),
        ("alpha", r"Alpha"),
        ("beta", r"Beta"),
        ("demo", r"Demo"),
        ("retail", r"Retail|Burn Bright"),
    ):
        if re.search(motif, noms):
            return code
    trouve = re.search(r"alpha|b[eê]ta|retail|promo", titre)
    return trouve[0].replace("ê", "e") if trouve else None


def langue(a, e):
    if re.search(r"🇫🇷|\b(fr|vf|fran[cç]aise?s?)\b", a["titre"].lower()):
        return "fr"
    if re.search(r"🇬🇧|🇺🇸|\b(en|eng|vo|anglaise?s?|english)\b", a["titre"].lower()):
        return "en"
    langues = {ligne["langue"] for ligne in e["lignes"]}
    # Le scellé est au catalogue dans les deux langues au même prix : seul le titre peut trancher.
    return langues.pop() if len(langues) == 1 and not a["type"].startswith("scelle") else None


def ligne(a, e, place):
    date, estimee = date_annonce(a)
    brute = {
        "k": a["cle"],
        "t": a["titre"],
        "u": a["url"],
        "p": a["prix"],
        "tot": a["total"],
        "pa": a.get("prix_avant"),
        "ty": a["type"].removeprefix("scelle:"),
        "sc": a["type"].startswith("scelle"),
        "ds": a["description"].strip()[:1500],
        "et": a.get("etat"),
        "em": a.get("emballage"),
        "pro": a["pro"],
        "fa": a.get("favoris"),
        "np": a.get("photos"),
        "vi": a.get("ville"),
        "dp": a.get("departement"),
        "lv": a.get("livraison"),
        "ng": a.get("negociable"),
        "nv": a.get("note_vendeur"),
        "av": a.get("avis_vendeur"),
        "res": a.get("statut") == "pending",
        "d": date,
        "de": estimee,
        "vu": a["vue_le"],
        "co": e["cote"],
        "ba": e["bas"],
        "m30": e["moyenne30"],
        "v": e["verdict"],
        "cf": e["confiance"],
        "pt": e["partielle"],
        "nc": e["cartes"],
        "nb": e["boosters"],
        "al": e["alertes"],
        "ed": edition(a, e),
        "lg": langue(a, e),
        "ra": e["lignes"][0]["rarete"] if e["lignes"] and not a["type"].startswith("scelle") else None,
        "li": [[x["nom"], x["numero"], x["extension"], x["langue"], x["rarete"], x["prix"], x["quantite"], x["anglais"]] for x in e["lignes"][:40]],
        "al_n": e["ailleurs"]["nombre"],
        "al_p": [[x["cle"], x["prix"]] for x in e["ailleurs"]["moins_chers"]],
        "im": place,
    }
    return {cle: v for cle, v in brute.items() if v not in (None, False, "", [], 0) or cle in ("p", "co")}


def planches(annonces):
    """Une page ne porte pas 3 000 fichiers : 48 photos par planche, les annonces du même intérêt ensemble."""
    dossier = SORTIE / "photos"
    dossier.mkdir(parents=True)
    places = {}
    avec = [a for a in annonces if (PHOTOS / f"{a['cle']}.jpg").exists()]
    par_planche = COLONNES * RANGEES
    for debut in range(0, len(avec), par_planche):
        planche = Image.new("RGB", (LARGEUR * COLONNES, HAUTEUR * RANGEES), (24, 25, 27))
        for i, a in enumerate(avec[debut : debut + par_planche]):
            with Image.open(PHOTOS / f"{a['cle']}.jpg") as photo:
                photo.thumbnail((LARGEUR, HAUTEUR))
                x = i % COLONNES * LARGEUR + (LARGEUR - photo.width) // 2
                y = i // COLONNES * HAUTEUR + (HAUTEUR - photo.height) // 2
                planche.paste(photo, (x, y))
            places[a["cle"]] = [debut // par_planche, i]
        planche.save(dossier / f"{debut // par_planche}.webp", quality=62, method=5)
    return places


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    lu = json.loads(RETENUES.read_text(encoding="utf-8"))
    evaluations = json.loads((RETENUES.parent / "evaluations.json").read_text(encoding="utf-8"))
    par_cle = {e["cle"]: e for e in evaluations["annonces"]}
    annonces = sorted(lu["annonces"], key=lambda a: (RANG.index(par_cle[a["cle"]]["verdict"]), -(par_cle[a["cle"]]["cote"] or 0)))
    if SORTIE.exists():
        shutil.rmtree(SORTIE)
    places = planches(annonces)
    entete = {"releves": lu["releves"], "prix_du": evaluations["prix_du"]}
    lignes = [json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in [entete, *(ligne(a, par_cle[a["cle"]], places.get(a["cle"])) for a in annonces)]]
    (SORTIE / "offres.json").write_text("[\n" + ",\n".join(lignes) + "\n]\n", encoding="utf-8")
    shutil.copy(MODELE, SORTIE / "index.html")
    shutil.copy(MODELE.with_suffix(".js"), SORTIE / "page.js")
    poids = sum(f.stat().st_size for f in SORTIE.rglob("*") if f.is_file()) / 1e6
    print(f"{len(annonces)} annonces, {len(places)} photos, {poids:.1f} Mo -> {SORTIE}")


if __name__ == "__main__":
    main()
