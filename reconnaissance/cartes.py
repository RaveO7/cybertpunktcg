"""Exemples d'entraînement : images du catalogue abîmées comme sur une photo d'annonce, et cartes corrigées par les membres."""
import json
import zlib
from pathlib import Path

import cv2
import numpy as np

RACINE = Path(__file__).resolve().parent.parent
IMAGES = RACINE / "public" / "card-images"
CATALOGUE = RACINE / "tests" / "fixtures" / "catalog.json"
# Écrit par scripts/export-corrections.ts.
CORRECTIONS = RACINE / "data" / "corrections"
LARGEUR, HAUTEUR = 96, 128
# Corrélation à partir de laquelle deux dessins sont le même.
MEME_DESSIN = 0.61
# Une correction sur cinq sert à l'examen, jamais à l'entraînement.
PART_EXAMEN = 5


def _dessin(image):
    """Dessin seul, réduit : sans titre ni texte, qui changent avec la langue."""
    carte = lire_carte(image)[45:205, 15:225]
    return cv2.resize(cv2.GaussianBlur(carte, (0, 0), 2), (63, 48), interpolation=cv2.INTER_AREA)


def _ressemblance(a, b):
    """Meilleure corrélation du centre de `a` dans `b` : une édition recadre ou agrandit souvent un peu le dessin."""
    centre = a[8:40, 10:53]
    echelles = (0.85, 0.92, 1, 1.08, 1.16)
    tailles = [(round(centre.shape[1] * e), round(centre.shape[0] * e)) for e in echelles]
    return max(float(cv2.matchTemplate(b, cv2.resize(centre, t), cv2.TM_CCOEFF_NORMED).max()) for t in tailles)


def _proximite(groupe, dessin):
    return max(_ressemblance(autre, dessin) for autre, _ in groupe)


def _rang(code):
    """Édition la plus courante d'abord, comme setRank de src/lib/card-recognition/select-printings.ts."""
    if code.startswith("welcometonightcityretail"):
        return 0
    return 1 if "retail" in code else 2 if "beta" in code else 3


def illustrations():
    """Images regroupées par dessin : langues et éditions d'une même carte se confondent sur une photo floue.

    Comparées à l'œil et non par numéro : un même numéro a parfois deux dessins, et un dessin plusieurs numéros.
    """
    catalogue = json.loads(CATALOGUE.read_text(encoding="utf-8"))
    codes = {s["id"]: s["code"] for s in catalogue["sets"]}
    par_carte = {}
    for tirage in catalogue["printings"]:
        code = codes[tirage["setId"]]
        if not tirage["imagePath"] or code.startswith("sealed"):
            continue
        image = tirage["imagePath"].split("/")[-1]
        if (IMAGES / image).exists():
            par_carte.setdefault(tirage["cardId"], []).append((_rang(code), image))
    groupes = []
    for _, tirages in sorted(par_carte.items()):
        dessins = []
        for _, image in sorted(tirages):
            dessin = _dessin(image)
            proche = max(dessins, key=lambda d: _proximite(d, dessin), default=None)
            if proche and _proximite(proche, dessin) > MEME_DESSIN:
                proche.append((dessin, image))
            else:
                dessins.append([(dessin, image)])
        groupes += [[image for _, image in groupe] for groupe in dessins]
    return groupes


def lire_carte(image):
    # Par octets : cv2.imread refuse les chemins accentués sous Windows.
    pixels = cv2.imdecode(np.fromfile(IMAGES / image, np.uint8), cv2.IMREAD_COLOR)
    return cv2.resize(pixels, (240, 335), interpolation=cv2.INTER_AREA)


def lire_corrections(groupe_de):
    """Cartes corrigées : (entraînement, examen), chacune une liste (morceau de photo, illustration)."""
    fichier = CORRECTIONS / "corrections.json"
    if not fichier.exists():
        return [], []
    entrainement, examen = [], []
    for entree in json.loads(fichier.read_text(encoding="utf-8")):
        groupe = groupe_de.get((entree["correct"] or {}).get("image"))
        pixels = cv2.imdecode(np.fromfile(CORRECTIONS / entree["file"], np.uint8), cv2.IMREAD_COLOR)
        if groupe is None or pixels is None:
            continue
        # Tiré du nom : une correction reste du même côté d'un entraînement à l'autre.
        cote = examen if zlib.crc32(entree["file"].encode()) % PART_EXAMEN == 0 else entrainement
        cote.append((pixels, groupe))
    return entrainement, examen


def cadrer(pixels):
    """Même cadrage que la page : le morceau entier dans l'image du réseau, sans déformer la carte."""
    h, w = pixels.shape[:2]
    echelle = min(LARGEUR / w, HAUTEUR / h)
    petit = cv2.resize(pixels, (max(1, round(w * echelle)), max(1, round(h * echelle))), interpolation=cv2.INTER_AREA)
    y, x = (HAUTEUR - petit.shape[0]) // 2, (LARGEUR - petit.shape[1]) // 2
    cadre = np.zeros((HAUTEUR, LARGEUR, 3), np.uint8)
    cadre[y : y + petit.shape[0], x : x + petit.shape[1]] = petit
    return cadre


def _eclairer(image, r):
    h, w = image.shape[:2]
    image = image * r.uniform(0.45, 1.15) * r.uniform(0.85, 1.15, 3).astype(np.float32)
    if r.random() < 0.5:  # Voile de la pochette.
        image = image * r.uniform(0.5, 1) + r.uniform(0, 70)
    if r.random() < 0.45:  # Reflet.
        reflet = np.zeros((h, w), np.float32)
        a, b = (tuple(int(v) for v in p) for p in r.uniform(0, 1, (2, 2)) * [w, h])
        cv2.line(reflet, a, b, 1.0, int(r.integers(15, 90)))
        reflet = cv2.resize(cv2.GaussianBlur(cv2.resize(reflet, (75, 100)), (0, 0), r.uniform(3, 10)), (w, h))
        image += reflet[..., None] * r.uniform(40, 190) * (r.uniform(0.5, 1, 3) if r.random() < 0.5 else 1)
    if r.random() < 0.35:  # Carte brillante : bandes arc-en-ciel en biais.
        yy, xx = np.mgrid[0:h:4, 0:w:4].astype(np.float32)
        angle = r.uniform(-1.2, 1.2)
        teinte = (xx * np.cos(angle) + yy * np.sin(angle)) / w * r.uniform(0.4, 2) + r.random()
        hsv = np.stack([(teinte % 1) * 179, np.full_like(teinte, r.integers(90, 255)), np.full_like(teinte, 255)], -1)
        bandes = cv2.resize(cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR), (w, h)).astype(np.float32)
        force = r.uniform(0.1, 0.5)
        image = image * (1 - force * 0.5) + bandes * force * (0.35 + image.mean(2, keepdims=True) / 255 * r.uniform(0.3, 1.2))
    return np.clip(image, 0, 255)


def _photographier(image, largeur, r):
    """Réduit à `largeur` pixels, puis flou, bruit et JPEG."""
    h, w = image.shape[:2]
    petit = cv2.resize(image, (largeur, max(1, round(largeur * h / w))), interpolation=cv2.INTER_AREA)
    if r.random() < 0.7:
        petit = cv2.GaussianBlur(petit, (0, 0), r.uniform(0.3, 1.6))
    if r.random() < 0.2:  # Bougé.
        trainee = np.zeros((5, 5), np.float32)
        trainee[2] = 0.2
        petit = cv2.filter2D(petit, -1, trainee if r.random() < 0.5 else trainee.T)
    petit = np.clip(petit + r.normal(0, r.uniform(0, 6), petit.shape), 0, 255).astype(np.uint8)
    if r.random() < 0.6:
        petit = cv2.imdecode(cv2.imencode(".jpg", petit, [cv2.IMWRITE_JPEG_QUALITY, int(r.integers(35, 95))])[1], cv2.IMREAD_COLOR)
    return petit


def _couleur(r):
    return tuple(int(v) for v in r.integers(0, 256, 3))


def _cacher(carte, r):
    """Carte en partie cachée : pastille ou étiquette de prix, cadre dessiné autour, doigt ou coin d'une autre carte."""
    h, w = carte.shape[:2]
    carte = carte.copy()
    if r.random() < 0.6:  # Pastille près du centre, le plus souvent avec un numéro.
        x, y = (int(v) for v in np.array([w, h]) * (0.5 + r.normal(0, 0.06, 2)))
        rayon = int(w * r.uniform(0.12, 0.27))
        fond = (0, 0, 0) if r.random() < 0.6 else _couleur(r)
        cv2.circle(carte, (x, y), rayon, fond, -1, cv2.LINE_AA)
        encre = (255, 255, 255) if sum(fond) < 380 else (0, 0, 0)
        cv2.putText(carte, str(r.integers(1, 60)), (x - rayon // 2, y + rayon // 3), cv2.FONT_HERSHEY_SIMPLEX, rayon / 30, encre, max(1, rayon // 12), cv2.LINE_AA)
    if r.random() < 0.6:  # Cadre de couleur vive, à peu près sur le bord.
        teinte = np.uint8([[[r.integers(0, 180), r.integers(150, 256), r.integers(180, 256)]]])
        couleur = tuple(int(v) for v in cv2.cvtColor(teinte, cv2.COLOR_HSV2BGR)[0, 0])
        coins = np.array([[0, 0], [w, 0], [w, h], [0, h]]) + r.normal(0, 0.03, (4, 2)) * w
        cv2.polylines(carte, [coins.astype(np.int32)], True, couleur, int(w * r.uniform(0.02, 0.09)), cv2.LINE_AA)
    if r.random() < 0.3:  # Doigt, étiquette ou autre carte, depuis un bord.
        angle = r.uniform(0, 2 * np.pi)
        centre = np.array([w, h]) * (0.5 + 0.5 * np.array([np.cos(angle), np.sin(angle)]))
        boite = (tuple(float(v) for v in centre), tuple(float(v) for v in r.uniform(0.2, 0.7, 2) * w), float(r.uniform(0, 180)))
        cv2.fillPoly(carte, [cv2.boxPoints(boite).astype(np.int32)], _couleur(r), cv2.LINE_AA)
    return carte


def abimer_carte(carte, voisines, r):
    """Carte du catalogue comme sur une photo de classeur : voisine, perspective, cadrage approximatif, lumière, flou."""
    h, w = carte.shape[:2]
    if r.random() < 0.45:
        carte = _cacher(carte, r)
    L, H = 300, 400
    fond = np.full((H, L, 3), r.integers(5, 70), np.uint8)
    if r.random() < 0.6:
        voisine = voisines[r.integers(len(voisines))]
        sx, sy = r.integers(-1, 2, 2)
        M = np.float32([[1, 0, int((L - w) / 2 + sx * w * 1.1)], [0, 1, int((H - h) / 2 + sy * h * 1.1)]])
        cv2.warpAffine(voisine, M, (L, H), fond, borderMode=cv2.BORDER_TRANSPARENT)
    taille = r.uniform(0.8, 1.3)
    coins = np.float32([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]) * taille
    # Souvent presque droite, parfois nettement penchée ; à l'envers ou sur le côté : essayé par la page.
    a = (r.normal(0, 5) if r.random() < 0.65 else r.uniform(-28, 28)) * np.pi / 180
    coins = coins @ np.float32([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
    coins[:, 0] += coins[:, 1] * r.normal(0, 0.12)
    coins[:, 1] *= r.uniform(0.8, 1.05)
    coins += r.normal(0, 0.025, (4, 2)) * w + [L / 2, H / 2]
    # Souvent bien cadrée, parfois décalée : l'endroit touché du doigt n'est jamais le centre exact.
    coins += (r.normal(0, 0.05, 2) if r.random() < 0.5 else r.uniform(-0.17, 0.17, 2)) * [w, h]
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [w, 0], [w, h], [0, h]]), coins.astype(np.float32))
    image = cv2.warpPerspective(carte, M, (L, H), fond.copy(), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_TRANSPARENT)
    # Largeur de la carte sur la photo : de 30 à 150 pixels.
    largeur = int(np.exp(r.uniform(np.log(30), np.log(150))) * L / w)
    petit = _photographier(_eclairer(image.astype(np.float32), r), largeur, r)
    grand = (int(L * LARGEUR / w), int(H * HAUTEUR / h))
    sortie = cv2.resize(petit, grand, interpolation=cv2.INTER_LINEAR if largeur < grand[0] else cv2.INTER_AREA)
    y, x = (sortie.shape[0] - HAUTEUR) // 2, (sortie.shape[1] - LARGEUR) // 2
    return sortie[y : y + HAUTEUR, x : x + LARGEUR]


def varier_correction(morceau, r):
    """Vraie photo : à peine modifiée, pour ne pas apprendre par cœur le même morceau."""
    h, w = morceau.shape[:2]
    M = cv2.getRotationMatrix2D((w / 2, h / 2), r.normal(0, 3), r.uniform(0.9, 1.15))
    M[:, 2] += r.normal(0, 0.03, 2) * [w, h]
    image = cv2.warpAffine(morceau, M, (w, h), borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    image = np.clip(image * r.uniform(0.7, 1.2) + r.uniform(-15, 25), 0, 255).astype(np.uint8)
    return cadrer(image)


def normaliser(lot):
    """Lot (n, h, l, BVR) en (n, RVB, h, l) centré et réduit ; même calcul dans src/lib/card-recognition/blurry-card-net.ts."""
    lot = lot[..., ::-1].astype(np.float32)
    moyenne = lot.mean((1, 2, 3), keepdims=True)
    return ((lot - moyenne) / (lot.std((1, 2, 3), keepdims=True) + 8)).transpose(0, 3, 1, 2)
