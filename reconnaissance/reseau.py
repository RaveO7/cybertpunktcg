"""Petits réseaux de la reconnaissance, et leur export pour le navigateur (src/lib/card-recognition/small-net.ts)."""
import json
import struct

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from cartes import HAUTEUR, LARGEUR

CANAUX = (24, 48, 96, 160, 256)
DESCRIPTION = 128
CANAUX_ZONE = (24, 48, 96, 128)


def _bloc(entree, sortie, noyau=3, pas=1, separe=False):
    convolution = nn.Conv2d(entree, sortie, noyau, pas, noyau // 2, groups=entree if separe else 1, bias=False)
    return nn.Sequential(convolution, nn.BatchNorm2d(sortie), nn.ReLU())


def _blocs(couleurs, canaux):
    """Chaque étage divise la taille de l'image par deux."""
    blocs, entree = [_bloc(couleurs, canaux[0], 3, 2)], canaux[0]
    for sortie in canaux[1:]:
        blocs += [
            _bloc(entree, entree, 3, 2, separe=True),
            _bloc(entree, sortie, 1),
            _bloc(sortie, sortie, 3, 1, separe=True),
            _bloc(sortie, sortie, 1),
        ]
        entree = sortie
    return nn.Sequential(*blocs)


class Reseau(nn.Module):
    """Dessin d'une carte floue."""

    def __init__(self, illustrations):
        super().__init__()
        self.blocs = _blocs(3, CANAUX)
        self.dense = nn.Linear(CANAUX[-1] * (LARGEUR // 32) * (HAUTEUR // 32), DESCRIPTION)
        self.references = nn.Parameter(torch.randn(illustrations, DESCRIPTION))

    def forward(self, x):
        """Ressemblance (cosinus) avec chaque illustration."""
        return F.normalize(self.dense(self.blocs(x).flatten(1))) @ F.normalize(self.references).T


class ReseauZone(nn.Module):
    """Zone d'une carte (tampon ou numéro) en niveaux de gris : une note par réponse possible."""

    def __init__(self, pixels, reponses):
        super().__init__()
        self.blocs = _blocs(1, CANAUX_ZONE)
        self.dense = nn.Linear(CANAUX_ZONE[-1] * (pixels[0] // 16) * (pixels[1] // 16), DESCRIPTION)
        self.sortie = nn.Linear(DESCRIPTION, reponses)
        self.oubli = nn.Dropout(0.2)

    def forward(self, x):
        return self.sortie(self.oubli(F.relu(self.dense(self.blocs(x).flatten(1)))))


def _ecrire(chemin, entete, blocs, denses):
    """En-tête JSON, échelles et biais en décimaux, puis poids en octets signés : ≈ 4 fois moins lourd, aussi précis.

    `denses` : couples (poids, biais ou None).
    """
    couches, poids, biais = [], [], []
    for convolution, norme, _ in blocs:
        # Normalisation intégrée à la convolution : rien à recalculer dans le navigateur.
        gain = norme.weight / torch.sqrt(norme.running_var + norme.eps)
        poids.append(convolution.weight * gain[:, None, None, None])
        biais.append(norme.bias - norme.running_mean * gain)
        couches.append(
            {
                "input": convolution.in_channels,
                "output": convolution.out_channels,
                "kernel": convolution.kernel_size[0],
                "stride": convolution.stride[0],
                "depthwise": convolution.groups > 1,
            }
        )
    poids += [p for p, _ in denses]
    biais += [b for _, b in denses if b is not None]
    lignes = [p.detach().cpu().flatten(1).numpy() for p in poids]
    echelles = [np.maximum(np.abs(p).max(1), 1e-8) / 127 for p in lignes]
    entete = json.dumps({**entete, "layers": couches, "embedding": DESCRIPTION}, separators=(",", ":"), ensure_ascii=False).encode()
    entete += b" " * (-len(entete) % 4)
    with open(chemin, "wb") as fichier:
        fichier.write(struct.pack("<I", len(entete)) + entete)
        for valeurs in [*echelles, *(b.detach().cpu().numpy() for b in biais)]:
            fichier.write(valeurs.astype("<f4").tobytes())
        for p, echelle in zip(lignes, echelles):
            fichier.write(np.round(p / echelle[:, None]).astype(np.int8).tobytes())


def exporter(reseau, groupes, chemin):
    entete = {"width": LARGEUR, "height": HAUTEUR, "artworks": groupes}
    _ecrire(chemin, entete, reseau.blocs, [(reseau.dense.weight, reseau.dense.bias), (F.normalize(reseau.references), None)])


def exporter_zone(reseau, entete, chemin):
    _ecrire(chemin, entete, reseau.blocs, [(reseau.dense.weight, reseau.dense.bias), (reseau.sortie.weight, reseau.sortie.bias)])
