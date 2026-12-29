"""Exemples pour lire l'édition d'une carte : tampon (sous la RAM), numéro (étiquette jaune, en bas à gauche) et langue (titre et texte).

Deux tirages d'une même carte ont le même dessin : seuls ces endroits les distinguent.
"""
import json
import re

import cv2
import numpy as np

import cartes

# Taille de carte à laquelle les images du catalogue sont lues : assez pour le numéro, haut de 16 pixels.
CARTE_L, CARTE_H = 733, 1023
# Rectangle lu sur la carte (centre, largeur et hauteur en largeurs de carte, angle en degrés) et taille de l'image donnée
# au réseau. Le numéro est imprimé en biais : redressé, il est lu deux fois plus grand.
ZONES = {
    "stamp": {"x": 0.7935, "y": 0.4245, "width": 0.413, "height": 0.413, "angle": 0, "pixels": (64, 64)},
    "number": {"x": 0.082, "y": 1.2995, "width": 0.196, "height": 0.098, "angle": 45, "pixels": (128, 64)},
    "language": {"x": 0.46, "y": 1.1, "width": 0.8, "height": 0.44, "angle": 0, "pixels": (176, 96)},
}
# Marge gardée autour : la carte n'est jamais localisée au pixel près.
MARGE = 0.06

TAMPONS = ["none", "beta", "wtnc-2026", "brawl-champ", "judge", "showdown-champ", "edgerunner-regional", "edgerunner-finalist", "edgerunner-champion"]
CHIFFRES = list("0123456789")
LANGUES = ["en", "fr"]
# Une question par ligne ; le réseau répond à toutes celles de sa zone.
QUESTIONS = {
    "stamp": [TAMPONS],
    "number": [["", "β", "A", "N"], CHIFFRES, CHIFFRES, CHIFFRES, ["", "a", "b"]],
    "language": [LANGUES],
}
# Réponse inconnue : ignorée par l'entraînement (ignore_index de PyTorch).
IGNOREE = -100
# Part des exemples tirés de vraies photos, quand il y en a.
PART_REELLES = 0.35
# Numéro imprimé différent de celui du catalogue : numéro provisoire, ou image d'une autre édition (904914).
NUMEROS_IMPRIMES = {"10": "010", "904914": "004a", "904978": "A032", "904980": "A033", "904982": "A034"}


def _tampon(code, numero):
    """Tampon imprimé, relevé à l'œil sur toutes les images du catalogue."""
    code = code.removesuffix("-fr")
    n = int(re.sub(r"\D", "", numero))
    if code == "prereleasebeta":
        return "beta"
    if code == "prereleaseretail":
        return "wtnc-2026"
    if code == "judgepromos" or (code, n) in {("nightcitybrawls1", 37), ("nightcityshowdowns1", 5)}:
        return "judge"
    if code == "nightcitybrawls1" and 19 <= n <= 36:
        return "brawl-champ"
    if (code, n) == ("nightcityshowdowns1", 4):
        return "showdown-champ"
    if code == "edgerunneropens1":
        if 8 <= n <= 11 or 16 <= n <= 19:
            return "edgerunner-regional"
        if 20 <= n <= 23:
            return "edgerunner-finalist"
        if 24 <= n <= 27:
            return "edgerunner-champion"
    return "none"


def tirages():
    """Tirages du catalogue : image, carte et réponses attendues pour chaque zone."""
    catalogue = json.loads(cartes.CATALOGUE.read_text(encoding="utf-8"))
    codes = {s["id"]: s["code"] for s in catalogue["sets"]}
    resultat = []
    for tirage in catalogue["printings"]:
        code = codes[tirage["setId"]]
        if not tirage["imagePath"] or code.startswith("sealed"):
            continue
        numero = NUMEROS_IMPRIMES.get(tirage["collectorNumber"], tirage["collectorNumber"])
        lu = re.fullmatch(r"([βAN]?)(\d)(\d)(\d)([ab]?)", numero)
        if not lu:
            raise ValueError(f"Numéro inconnu : {numero} ({code})")
        resultat.append(
            {
                "image": tirage["imagePath"].split("/")[-1],
                "carte": tirage["cardId"],
                "stamp": [TAMPONS.index(_tampon(code, numero))],
                "number": [reponses.index(r) for reponses, r in zip(QUESTIONS["number"], lu.groups())],
                "language": [LANGUES.index(tirage["language"])],
            }
        )
    return resultat


def coins(zone):
    """Coins du rectangle par rapport à son centre, dans l'ordre de lecture, en largeurs de carte."""
    z = ZONES[zone]
    a = np.deg2rad(z["angle"])
    droits = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1]]) * [z["width"] / 2, z["height"] / 2]
    return droits @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])


def cote(zone):
    """Côté du carré qui contient le rectangle et sa marge, en largeurs de carte."""
    return 2 * (np.abs(coins(zone)).max() + MARGE)


def _decouper(carte, zone):
    """Carré autour de la zone ; hors de la carte, noir."""
    demi = round(cote(zone) / 2 * CARTE_L)
    x, y = round(ZONES[zone]["x"] * CARTE_L), round(ZONES[zone]["y"] * CARTE_L)
    grand = cv2.copyMakeBorder(carte, demi, demi, demi, demi, cv2.BORDER_CONSTANT, value=(12, 12, 12))
    morceau = grand[y : y + 2 * demi, x : x + 2 * demi]
    # Le double de ce que le réseau en verra suffit, et les exemples se préparent bien plus vite.
    utile = min(morceau.shape[0], max(ZONES[zone]["pixels"]) * 3, 400)
    return cv2.resize(morceau, (utile, utile), interpolation=cv2.INTER_AREA)


def lire_zones(liste):
    for tirage in liste:
        pixels = cv2.imdecode(np.fromfile(cartes.IMAGES / tirage["image"], np.uint8), cv2.IMREAD_COLOR)
        carte = cv2.resize(pixels, (CARTE_L, CARTE_H), interpolation=cv2.INTER_AREA)
        tirage["zones"] = {zone: _decouper(carte, zone) for zone in ZONES}
    return liste


def lire_reelles(dossier, liste, sauf=()):
    """Cartes d'annonces corrigées à la main (scripts/annonces/), redressées ; `sauf` : annonces gardées pour l'examen."""
    connus = {tirage["image"]: tirage for tirage in liste}
    masque = masque_etiquette(liste)
    reelles = []
    for reponses in sorted(dossier.glob("*/reponses.json")):
        annonce = reponses.parent
        if annonce.name in sauf:
            continue
        cartes_vues = {c["id"]: c for c in json.loads((annonce / "analyse.json").read_text(encoding="utf-8"))["cards"]}
        for cle, reponse in json.loads(reponses.read_text(encoding="utf-8")).items():
            tirage = connus.get(reponse.get("image"))
            if not tirage or cle not in cartes_vues:
                continue
            pixels = cv2.imdecode(np.fromfile(annonce / "cartes" / f"{cle.replace(':', '_')}.jpg", np.uint8), cv2.IMREAD_COLOR)
            (a, b) = cartes_vues[cle]["quad"][:2]
            zones = {zone: _decouper(pixels, zone) for zone in ZONES}
            numero = tirage["number"]
            if reponse.get("unreadable"):
                # Édition : celle de l'annonce. Chiffres : personne ne les a lus, le réseau n'est pas jugé dessus.
                numero = numero[:1] + [IGNOREE] * (len(numero) - 1)
            reelles.append(
                {
                    "image": f"{annonce.name}/{cle}",
                    "carte": tirage["carte"],
                    "stamp": tirage["stamp"],
                    "number": numero,
                    "language": tirage["language"],
                    "largeur": float(np.hypot(b["x"] - a["x"], b["y"] - a["y"])),
                    "lisible": _etiquette_visible(zones["number"], masque),
                    "zones": zones,
                }
            )
    return reelles


def calques(liste):
    """Opacité de chaque tampon blanc, pour le poser sur n'importe quelle carte : il est clair sur toutes ses images, le reste non."""
    masques = {}
    for tampon in range(1, len(TAMPONS)):
        images = [t["zones"]["stamp"].min(2) for t in liste if t["stamp"] == [tampon]]
        # Pas le minimum : le tampon d'une image est parfois un peu décalé.
        clair = np.percentile(images, 10, axis=0).astype(np.float32)
        masques[tampon] = np.clip((clair - 110) / 110, 0, 1)
    return masques


def masque_etiquette(liste):
    """Place de l'étiquette jaune, la même sur toutes les cartes : jaune sur la plupart des images du catalogue."""
    jaunes = []
    for tirage in liste:
        teinte = cv2.cvtColor(tirage["zones"]["number"], cv2.COLOR_BGR2HSV)
        jaunes.append(cv2.inRange(teinte, (22, 150, 150), (34, 255, 255)) > 0)
    # Les chiffres noirs ne sont pas jaunes : fermés, puis entourés.
    commun = cv2.morphologyEx((np.mean(jaunes, axis=0) > 0.6).astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    contours, _ = cv2.findContours(commun, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    return cv2.fillPoly(np.zeros_like(commun), [cv2.convexHull(max(contours, key=cv2.contourArea))], 255)


def _transplanter(etiquette, autre, masque):
    """Étiquette jaune posée sur le coin d'une autre carte : le numéro ne se devine pas au décor."""
    return np.where(masque[..., None] > 0, etiquette, autre)


def _etiquette_visible(pixels, masque):
    """Vraie photo : l'étiquette est jaune là où elle doit être, donc ni cachée par une autre carte ni hors de la photo."""
    zone = pixels[masque > 0].astype(np.float32)
    jaune = (zone[:, 1:].min(1) - zone[:, 0]) / (zone.max(1) + 1)
    return bool(np.median(jaune) > 0.17 and (jaune > 0.1).mean() > 0.65)


def _reetiqueter(photo, largeur, modele, masque, r):
    """Étiquette du catalogue posée sur une vraie photo, aussi floue et éclairée que celle qu'elle remplace."""
    cote_px = max(12, round(cote("number") * largeur))
    petit = cv2.GaussianBlur(cv2.resize(modele, (cote_px, cote_px), interpolation=cv2.INTER_AREA), (0, 0), r.uniform(0.3, 1.1))
    pose = cv2.resize(petit, photo.shape[1::-1], interpolation=cv2.INTER_CUBIC).astype(np.float32)
    dedans = masque > 0
    pose = (pose - pose[dedans].mean(0)) * r.uniform(0.5, 1) + photo[dedans].mean(0)
    opacite = cv2.GaussianBlur(masque, (0, 0), 0.4 * photo.shape[0] / cote_px)[..., None] / 255
    return np.clip(photo * (1 - opacite) + pose * opacite, 0, 255).astype(np.uint8)


def _gener(pixels, zone, r):
    """Mise au point ratée, et zone en partie cachée : doigt, étiquette de prix, bord d'une autre carte ou d'une pochette."""
    h, w = pixels.shape[:2]
    pixels = pixels.copy()
    if r.random() < 0.12:
        boite = (tuple(r.uniform(0.1, 0.9, 2) * w), tuple(r.uniform(0.1, 0.6, 2) * w), r.uniform(0, 180))
        cv2.fillPoly(pixels, [cv2.boxPoints(boite).astype(np.int32)], cartes._couleur(r), cv2.LINE_AA)
    if r.random() < 0.12:
        a, b = (tuple(int(v) for v in p) for p in r.uniform(-0.1, 1.1, (2, 2)) * w)
        cv2.line(pixels, a, b, cartes._couleur(r), int(w * r.uniform(0.01, 0.06)), cv2.LINE_AA)
    if r.random() < 0.3:  # Flou proportionnel à la carte : une grande carte aussi peut être floue.
        pixels = cv2.GaussianBlur(pixels, (0, 0), r.uniform(0.001, 0.01) * w / cote(zone))
    return pixels


def photographier(pixels, zone, r):
    """Zone vue sur une photo : carte de 110 à 700 pixels de large, mal localisée de quelques pixels, puis abîmée."""
    largeur = np.exp(r.uniform(np.log(110), np.log(700)))
    petit = cartes._photographier(cartes._eclairer(_gener(pixels, zone, r).astype(np.float32), r), max(12, round(cote(zone) * largeur)), r)
    return _redresser(petit, zone, r), largeur


def rephotographier(pixels, zone, largeur, r):
    """Vraie photo, déjà floue et éclairée : à peine changée (lumière, taille, flou, compression) pour ne pas être apprise par cœur."""
    cote_px = max(12, round(cote(zone) * largeur * r.uniform(0.75, 1.1)))
    petit = cv2.resize(pixels, (cote_px, cote_px), interpolation=cv2.INTER_AREA).astype(np.float32)
    petit = (petit - 128) * r.uniform(0.75, 1.25) + 128 + r.normal(0, 14) + r.normal(0, r.uniform(0, 4), petit.shape)
    if r.random() < 0.3:
        petit = cv2.GaussianBlur(petit, (0, 0), r.uniform(0.3, 0.8))
    petit = np.clip(petit, 0, 255).astype(np.uint8)
    if r.random() < 0.4:
        petit = cv2.imdecode(cv2.imencode(".jpg", petit, [cv2.IMWRITE_JPEG_QUALITY, int(r.integers(50, 95))])[1], cv2.IMREAD_COLOR)
    return _redresser(petit, zone, r)


def _redresser(petit, zone, r):
    """Zone lue comme dans le navigateur, sur une carte mal localisée de quelques pixels."""
    l, h = ZONES[zone]["pixels"]
    gris = cv2.cvtColor(petit, cv2.COLOR_BGR2GRAY).astype(np.float32)
    ecart = r.normal(0, 0.012, 2) + r.normal(0, 0.005, (4, 2))
    lus = (coins(zone) + ecart + cote(zone) / 2) * gris.shape[0] / cote(zone)
    # Sur-échantillonné puis réduit : même moyenne que la lecture dans le navigateur.
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [2 * l, 0], [2 * l, 2 * h], [0, 2 * h]]), lus.astype(np.float32))
    droit = cv2.warpPerspective(gris, M, (2 * l, 2 * h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    return cv2.resize(droit, (l, h), interpolation=cv2.INTER_AREA)


class Tirage:
    """Tire au hasard des exemples équilibrés : autant de chaque tampon, autant de chaque préfixe."""

    def __init__(self, liste, zone, masques):
        self.reelles = {}
        for tirage in liste:
            if "largeur" in tirage and (zone != "number" or tirage["lisible"]):
                self.reelles.setdefault(tirage[zone][0], []).append(tirage)
        liste = [tirage for tirage in liste if "largeur" not in tirage]
        self.liste, self.zone, self.masques = liste, zone, masques
        self.etiquette = masque_etiquette(liste) if zone == "number" else None
        self.par_reponse = {}
        for tirage in liste:
            self.par_reponse.setdefault(tirage[zone][0], []).append(tirage)
        self.vierges = [t for t in liste if t["stamp"] == [0]]
        poids = {"stamp": [0.4] + [0.075] * 8, "number": [0.45, 0.35, 0.18, 0.02], "language": [0.5, 0.5]}[zone]
        self.reponses = [i for i in range(len(poids)) if i in self.par_reponse or zone == "stamp"]
        self.poids = np.array([poids[i] for i in self.reponses]) / sum(poids[i] for i in self.reponses)

    def exemple(self, r):
        if self.reelles and r.random() < PART_REELLES:
            # Autant de chaque réponse, sauf les plus rares : une seule photo répétée sans cesse serait apprise par cœur.
            groupes = list(self.reelles.values())
            poids = np.minimum([len(g) for g in groupes], 40).astype(float)
            groupe = groupes[r.choice(len(groupes), p=poids / poids.sum())]
            tirage = groupe[r.integers(len(groupe))]
            if self.zone == "number" and r.random() < 0.6:
                # Les vraies beta viennent de lots empilés, les retail de lots rangés : le décor donnerait la réponse.
                groupe = self.par_reponse[int(r.choice(self.reponses, p=self.poids))]
                modele = groupe[r.integers(len(groupe))]
                pixels = _reetiqueter(tirage["zones"]["number"], tirage["largeur"], modele["zones"]["number"], self.etiquette, r)
                return rephotographier(pixels, "number", tirage["largeur"], r), modele["number"]
            return rephotographier(tirage["zones"][self.zone], self.zone, tirage["largeur"], r), tirage[self.zone]
        reponse = int(r.choice(self.reponses, p=self.poids))
        propres = self.par_reponse.get(reponse, [])
        if self.zone == "stamp" and reponse and (not propres or r.random() < 0.7):
            fond = self.vierges[r.integers(len(self.vierges))]["zones"]["stamp"]
            opacite = self.masques[reponse][..., None] * r.uniform(0.85, 1)
            pixels = (fond * (1 - opacite) + 250 * opacite).astype(np.uint8)
            return photographier(pixels, self.zone, r)[0], [reponse]
        tirage = propres[r.integers(len(propres))]
        pixels = tirage["zones"][self.zone]
        if self.zone == "number" and r.random() < 0.5:
            pixels = _transplanter(pixels, self.liste[r.integers(len(self.liste))]["zones"]["number"], self.etiquette)
        return photographier(pixels, self.zone, r)[0], tirage[self.zone]


def normaliser(lot):
    """Lot (n, h, l) en (n, 1, h, l) centré et réduit ; même calcul dans src/lib/card-recognition/small-net.ts."""
    lot = lot.astype(np.float32)
    moyenne = lot.mean((1, 2), keepdims=True)
    return ((lot - moyenne) / (lot.std((1, 2), keepdims=True) + 8))[:, None]
