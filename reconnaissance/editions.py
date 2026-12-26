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


def calques(liste):
    """Opacité de chaque tampon blanc, pour le poser sur n'importe quelle carte : il est clair sur toutes ses images, le reste non."""
    masques = {}
    for tampon in range(1, len(TAMPONS)):
        images = [t["zones"]["stamp"].min(2) for t in liste if t["stamp"] == [tampon]]
        # Pas le minimum : le tampon d'une image est parfois un peu décalé.
        clair = np.percentile(images, 10, axis=0).astype(np.float32)
        masques[tampon] = np.clip((clair - 110) / 110, 0, 1)
    return masques


def _transplanter(etiquette, autre):
    """Étiquette jaune posée sur le coin d'une autre carte : le numéro ne se devine pas au décor."""
    h, w = etiquette.shape[:2]
    masque = np.zeros((h, w), np.uint8)
    teinte = cv2.cvtColor(etiquette, cv2.COLOR_BGR2HSV)
    jaune = cv2.inRange(teinte, (22, 150, 150), (34, 255, 255))
    contours, _ = cv2.findContours(cv2.morphologyEx(jaune, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return etiquette
    plus_grand = max(contours, key=cv2.contourArea)
    if cv2.contourArea(plus_grand) < 0.03 * h * w:
        return etiquette
    cv2.fillPoly(masque, [cv2.convexHull(plus_grand)], 255)
    return np.where(masque[..., None] > 0, etiquette, autre)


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
    l, h = ZONES[zone]["pixels"]
    largeur = np.exp(r.uniform(np.log(110), np.log(700)))
    petit = cartes._photographier(cartes._eclairer(_gener(pixels, zone, r).astype(np.float32), r), max(12, round(cote(zone) * largeur)), r)
    gris = cv2.cvtColor(petit, cv2.COLOR_BGR2GRAY).astype(np.float32)
    ecart = r.normal(0, 0.012, 2) + r.normal(0, 0.005, (4, 2))
    lus = (coins(zone) + ecart + cote(zone) / 2) * gris.shape[0] / cote(zone)
    # Sur-échantillonné puis réduit : même moyenne que la lecture dans le navigateur.
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [2 * l, 0], [2 * l, 2 * h], [0, 2 * h]]), lus.astype(np.float32))
    droit = cv2.warpPerspective(gris, M, (2 * l, 2 * h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    return cv2.resize(droit, (l, h), interpolation=cv2.INTER_AREA), largeur


class Tirage:
    """Tire au hasard des exemples équilibrés : autant de chaque tampon, autant de chaque préfixe."""

    def __init__(self, liste, zone, masques):
        self.liste, self.zone, self.masques = liste, zone, masques
        self.par_reponse = {}
        for tirage in liste:
            self.par_reponse.setdefault(tirage[zone][0], []).append(tirage)
        self.vierges = [t for t in liste if t["stamp"] == [0]]
        poids = {"stamp": [0.4] + [0.075] * 8, "number": [0.45, 0.35, 0.18, 0.02], "language": [0.5, 0.5]}[zone]
        self.reponses = [i for i in range(len(poids)) if i in self.par_reponse or zone == "stamp"]
        self.poids = np.array([poids[i] for i in self.reponses]) / sum(poids[i] for i in self.reponses)

    def exemple(self, r):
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
            pixels = _transplanter(pixels, self.liste[r.integers(len(self.liste))]["zones"]["number"])
        return photographier(pixels, self.zone, r)[0], tirage[self.zone]


def normaliser(lot):
    """Lot (n, h, l) en (n, 1, h, l) centré et réduit ; même calcul dans src/lib/card-recognition/small-net.ts."""
    lot = lot.astype(np.float32)
    moyenne = lot.mean((1, 2), keepdims=True)
    return ((lot - moyenne) / (lot.std((1, 2), keepdims=True) + 8))[:, None]
