"""Lit une recherche ou une annonce Vinted : texte en JSON, corpus local, photos par URL.

    python vinted.py "cyberpunk" [--categorie 4874] [--page 2]   une page de résultats (titres, prix, offres)
    python vinted.py --index "cyberpunk" [--categorie 4874]       toutes les pages -> data/annonces-vinted/index.json
    python vinted.py --corpus [--photos]                          ouvre chaque fiche de l'index -> description + photos
    python vinted.py https://www.vinted.fr/items/<id>-...         une annonce complète (description, photos)

Usage personnel et local, à petit volume maîtrisé : jamais appelé par le site, qui respecte la protection
anti-robots. Un refus (403/429) arrête tout de suite : pas de nouvel essai ni d'autre identité. Reprise possible,
l'étape --corpus saute les fiches déjà enregistrées. Même idée que scripts/leboncoin : se connecter comme Chrome,
sans navigateur, en lisant les données dont Vinted se sert pour afficher la page.
"""

import argparse
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

from curl_cffi import requests

SITE = "https://www.vinted.fr"
# « Cartes à collectionner » : catégorie racine 4874 (Trading cards) et ses sous-catégories.
CATEGORIE_CARTES = 4874
DOSSIER = Path(__file__).resolve().parents[2] / "data" / "annonces-vinted"
EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif"}
PAUSE = 1.1  # entre deux pages de recherche
PAUSE_FICHE = 6.0  # entre deux fiches : Vinted limite fortement leur lecture
PER_PAGE = 96

# Dans le flux de la page, les guillemets sont échappés en \" ; on découpe un segment par article
# (chaque `productItem` jusqu'au suivant) puis on y cible les champs utiles.
MARQUEUR = '\\"productItem\\":{'
CH = {
    "id": re.compile(r'^\\"id\\":(\d+)'),
    "titre": re.compile(r'\\"title\\":\\"(.*?)\\"'),
    "url": re.compile(r'\\"url\\":\\"(/items/[^\\"]+)\\"'),
    "prix": re.compile(r'\\"price\\":\{\\"amount\\":\\"([\d.]+)\\",\\"currencyCode\\":\\"([A-Z]+)\\"'),
    "frais": re.compile(r'\\"serviceFee\\":\{\\"amount\\":\\"([\d.]+)\\"'),
    "total": re.compile(r'\\"totalItemPrice\\":\{\\"amount\\":\\"([\d.]+)\\"'),
    "business": re.compile(r'\\"isBusiness\\":(true|false)'),
}
PHOTO_F800 = re.compile(r'\\"url\\":\\"(https://images\d+\.vinted\.net/t/[^\\"]+?/f800/[^\\"]+?)\\"')
VIGNETTE = re.compile(r'\\"thumbnailUrl\\":\\"(https://images\d+\.vinted\.net/t/[^\\"]+?/310x430/[^\\"]+?)\\"')
TOTAL_ENTRIES = re.compile(r'\\"total_entries\\":(\d+)')
TOTAL_PAGES = re.compile(r'\\"total_pages\\":(\d+)')
LD_JSON = re.compile(r'<script type="application/ld\+json">(.*?)</script>', re.S)


class Introuvable(SystemExit):
    """Annonce supprimée ou vendue : on peut passer à la suivante, contrairement à un refus."""


def session_prete():
    """Session Chrome avec les cookies anonymes posés par la page d'accueil."""
    s = requests.Session(impersonate="chrome")
    s.get(SITE, timeout=20)
    return s


def lire(session, adresse):
    reponse = session.get(adresse, timeout=25)
    code = reponse.status_code
    if code in (401, 403, 429):
        sys.exit(f"Vinted refuse la lecture (HTTP {code}) : ne pas insister, réessayer plus tard.")
    if code in (404, 410):
        raise Introuvable("Page introuvable : annonce supprimée ou vendue.")
    if code != 200:
        sys.exit(f"Lecture impossible : HTTP {code}")
    return reponse.text


def url_recherche(texte, categorie, page):
    cat = f"&catalog[]={categorie}" if categorie else ""
    return f"{SITE}/catalog?search_text={requests.utils.quote(texte)}{cat}&order=newest_first&page={page}"


def articles_de_page(html):
    """Extrait les articles rendus dans le flux de la page (sans ouvrir les fiches)."""
    articles = []
    segments = html.split(MARQUEUR)[1:]
    for corps in segments:
        mid = CH["id"].match(corps)
        mprix = CH["prix"].search(corps)
        if not mid or not mprix:
            continue
        murl = CH["url"].search(corps)
        mtotal = CH["total"].search(corps)
        mfrais = CH["frais"].search(corps)
        mbiz = CH["business"].search(corps)
        photos = []
        for p in PHOTO_F800.finditer(corps):
            if p.group(1) not in photos:
                photos.append(p.group(1))
        mvig = VIGNETTE.search(corps)
        mtitre = CH["titre"].search(corps)
        articles.append({
            "id": int(mid.group(1)),
            "titre": mtitre.group(1) if mtitre else None,
            "prix": float(mprix.group(1)),
            "devise": mprix.group(2),
            "frais": float(mfrais.group(1)) if mfrais else None,
            "total": float(mtotal.group(1)) if mtotal else None,
            "pro": mbiz.group(1) == "true" if mbiz else None,
            "url": SITE + murl.group(1).split("?")[0] if murl else None,
            "vignette": mvig.group(1) if mvig else None,
            "photos": photos,
        })
    return articles


def recherche(session, texte, categorie, page):
    html = lire(session, url_recherche(texte, categorie, page))
    mt, mp = TOTAL_ENTRIES.search(html), TOTAL_PAGES.search(html)
    return {
        "total": int(mt.group(1)) if mt else None,
        "pages": int(mp.group(1)) if mp else None,
        "page": page,
        "articles": articles_de_page(html),
    }


def construire_index(session, texte, categorie):
    """Parcourt toutes les pages et écrit data/annonces-vinted/index.json."""
    DOSSIER.mkdir(parents=True, exist_ok=True)
    premiere = recherche(session, texte, categorie, 1)
    pages = premiere["pages"] or 1
    par_id = {a["id"]: a for a in premiere["articles"]}
    for page in range(2, pages + 1):
        time.sleep(PAUSE)
        for a in recherche(session, texte, categorie, page)["articles"]:
            par_id[a["id"]] = a
        print(f"  page {page}/{pages} — {len(par_id)} articles", file=sys.stderr)
    index = {
        "recherche": texte,
        "categorie": categorie,
        "total_annonce_par_vinted": premiere["total"],
        "recuperes": len(par_id),
        "articles": sorted(par_id.values(), key=lambda a: a["id"], reverse=True),
    }
    (DOSSIER / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    return index


def description_de_fiche(html):
    """La description vient du JSON-LD de la fiche."""
    m = LD_JSON.search(html)
    if not m:
        return None
    try:
        return json.loads(m.group(1)).get("description")
    except json.JSONDecodeError:
        return None


def photos_de_fiche(html, numero):
    """Adresses de toutes les photos de l'annonce, en grand (800 px), lues dans le flux de sa fiche."""
    debut = re.search(rf'\\"item_id\\":\\"{numero}\\",\\"photos\\":(?=\[)', html)
    if not debut:
        sys.exit("Fiche sans photos lisibles : Vinted a changé, ou montre un contrôle anti-robots.")
    # Le flux est une chaîne JSON : seuls ses guillemets sont échappés dans cette partie.
    photos, _ = json.JSONDecoder().raw_decode(html[debut.end():debut.end() + 200_000].replace('\\"', '"'))
    # Une même taille y figure sous plusieurs noms.
    return list(dict.fromkeys(v["url"] for p in photos for v in p["thumbnails"] if "/f800/" in v["url"]))


def enregistrer_photos(session, urls, dossier):
    dossier.mkdir(parents=True, exist_ok=True)
    fichiers = []
    for numero, url in enumerate(urls, 1):
        if numero > 1:
            time.sleep(0.4)
        reponse = session.get(url, timeout=25)
        if reponse.status_code in (401, 403, 429):
            sys.exit(f"Vinted refuse les photos (HTTP {reponse.status_code}) : ne pas insister, réessayer plus tard.")
        if reponse.status_code != 200:
            print(f"photo absente (HTTP {reponse.status_code}) : {url}", file=sys.stderr)
            continue
        ext = EXTENSIONS.get(reponse.headers.get("content-type", "").split(";")[0], "webp")
        fichier = dossier / f"photo-{numero:02}.{ext}"
        fichier.write_bytes(reponse.content)
        fichiers.append(str(fichier))
    # Seulement à la fin : un refus en cours de route ne fait rien perdre.
    for ancienne in dossier.glob("photo-*"):
        if str(ancienne) not in fichiers:
            ancienne.unlink()
    return fichiers


def lire_annonce(session, url, telecharger_photos, base=None):
    html = lire(session, url)
    # Les champs de base (titre, prix, photos) sont déjà dans l'index ; sinon on les relit dans la fiche.
    fiche = dict(base) if base else {"url": url}
    fiche["description"] = description_de_fiche(html)
    urls = fiche.get("photos") or []
    if telecharger_photos and urls:
        fiche["photos_locales"] = enregistrer_photos(session, urls, DOSSIER / str(fiche.get("id", urlsplit(url).path.split("/")[2].split("-")[0])))
    return fiche


def enrichir_corpus(session, telecharger_photos):
    """Ouvre chaque fiche de l'index pour sa description (et ses photos), en reprenant où on s'était arrêté.

    Vinted limite fortement la lecture des fiches : on y va doucement (pause longue, session rafraîchie
    régulièrement) et, sur un refus 429, on patiente un peu avant d'abandonner proprement — le travail déjà
    enregistré est conservé et la prochaine exécution repart de là."""
    index = json.loads((DOSSIER / "index.json").read_text(encoding="utf-8"))
    articles = index["articles"]
    faits = 0
    for i, a in enumerate(articles, 1):
        dossier = DOSSIER / str(a["id"])
        fichier = dossier / "annonce.json"
        if fichier.exists():
            continue
        if faits:
            time.sleep(PAUSE_FICHE)
        if faits and faits % 25 == 0:
            session = session_prete()  # cookies frais, pour durer plus longtemps
        try:
            fiche = lire_annonce(session, a["url"], telecharger_photos, base=a)
        except SystemExit as refus:
            print(str(refus), file=sys.stderr)
            break
        dossier.mkdir(parents=True, exist_ok=True)
        fichier.write_text(json.dumps(fiche, ensure_ascii=False, indent=1), encoding="utf-8")
        faits += 1
        if faits % 10 == 0:
            print(f"  {i}/{len(articles)} fiches ({faits} nouvelles)", file=sys.stderr)
    return {"total": len(articles), "nouvelles": faits, "deja": sum(1 for a in articles if (DOSSIER / str(a['id']) / 'annonce.json').exists())}


def telecharger_vignettes(session):
    """Enregistre la vignette (310x430) de chaque article de l'index, pour l'embarquer dans la page.

    Les images sont sur le CDN de Vinted (images1.vinted.net), moins strict que les fiches, mais on reste
    doux (petite pause). Reprenable : une vignette déjà enregistrée n'est pas retéléchargée."""
    index = json.loads((DOSSIER / "index.json").read_text(encoding="utf-8"))
    dossier = DOSSIER / "vignettes"
    dossier.mkdir(parents=True, exist_ok=True)
    faits = 0
    for i, a in enumerate(index["articles"], 1):
        url = a.get("vignette") or (a["photos"][0] if a.get("photos") else None)
        if not url:
            continue
        cible = dossier / f"{a['id']}.webp"
        if cible.exists():
            continue
        if faits:
            time.sleep(0.25)
        reponse = session.get(url, timeout=25)
        if reponse.status_code in (403, 429):
            print(f"CDN Vinted refuse (HTTP {reponse.status_code}) à {i} : reprise possible plus tard.", file=sys.stderr)
            break
        if reponse.status_code == 200:
            cible.write_bytes(reponse.content)
            faits += 1
        if faits and faits % 50 == 0:
            print(f"  {i}/{len(index['articles'])} vignettes ({faits} nouvelles)", file=sys.stderr)
    enregistrees = len(list(dossier.glob("*.webp")))
    return {"vignettes": enregistrees, "nouvelles": faits}


def main():
    o = argparse.ArgumentParser(description="Lit une recherche ou une annonce Vinted.")
    o.add_argument("demande", nargs="?", help="texte à chercher, ou adresse d'une annonce")
    o.add_argument("--categorie", type=int, default=CATEGORIE_CARTES, help="id de catégorie (défaut : cartes à collectionner)")
    o.add_argument("--page", type=int, default=1)
    o.add_argument("--index", action="store_true", help="récupérer toutes les pages dans index.json")
    o.add_argument("--corpus", action="store_true", help="ouvrir chaque fiche de l'index (description, photos)")
    o.add_argument("--vignettes", action="store_true", help="télécharger la vignette de chaque article (pour l'embarquer)")
    o.add_argument("--photos", action="store_true", help="télécharger les photos localement")
    c = o.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")

    with session_prete() as session:
        if c.vignettes:
            resultat = telecharger_vignettes(session)
        elif c.corpus:
            resultat = enrichir_corpus(session, c.photos)
        elif c.index:
            if not c.demande:
                o.error("--index attend un texte de recherche")
            resultat = {k: v for k, v in construire_index(session, c.demande, c.categorie).items() if k != "articles"}
        elif c.demande and c.demande.startswith(("http://", "https://")):
            a = urlsplit(c.demande)
            if a.hostname not in ("www.vinted.fr", "vinted.fr") or not a.path.startswith("/items/"):
                sys.exit(f"Adresse attendue : {SITE}/items/…")
            resultat = lire_annonce(session, f"{SITE}{a.path}", c.photos)
        elif c.demande:
            resultat = recherche(session, c.demande, c.categorie, c.page)
        else:
            o.error("donner un texte, une adresse, --index <texte> ou --corpus")
    print(json.dumps(resultat, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
