"""Petit réseau des cartes floues, et son export pour le navigateur (src/lib/card-recognition/blurry-card-net.ts)."""
import json
import struct

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from cartes import HAUTEUR, LARGEUR

CANAUX = (24, 48, 96, 160, 256)
DESCRIPTION = 128


def _bloc(entree, sortie, noyau=3, pas=1, separe=False):
    convolution = nn.Conv2d(entree, sortie, noyau, pas, noyau // 2, groups=entree if separe else 1, bias=False)
    return nn.Sequential(convolution, nn.BatchNorm2d(sortie), nn.ReLU())


class Reseau(nn.Module):
    def __init__(self, illustrations):
        super().__init__()
        blocs, entree = [_bloc(3, CANAUX[0], 3, 2)], CANAUX[0]
        for sortie in CANAUX[1:]:
            blocs += [
                _bloc(entree, entree, 3, 2, separe=True),
                _bloc(entree, sortie, 1),
                _bloc(sortie, sortie, 3, 1, separe=True),
                _bloc(sortie, sortie, 1),
            ]
            entree = sortie
        self.blocs = nn.Sequential(*blocs)
        self.dense = nn.Linear(entree * (LARGEUR // 32) * (HAUTEUR // 32), DESCRIPTION)
        self.references = nn.Parameter(torch.randn(illustrations, DESCRIPTION))

    def forward(self, x):
        """Ressemblance (cosinus) avec chaque illustration."""
        return F.normalize(self.dense(self.blocs(x).flatten(1))) @ F.normalize(self.references).T


def exporter(reseau, groupes, chemin):
    """En-tête JSON, échelles et biais en décimaux, puis poids en octets signés : ≈ 4 fois moins lourd, aussi précis."""
    couches, poids, biais = [], [], []
    for convolution, norme, _ in reseau.blocs:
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
    poids += [reseau.dense.weight, F.normalize(reseau.references)]
    biais.append(reseau.dense.bias)
    lignes = [p.detach().cpu().flatten(1).numpy() for p in poids]
    echelles = [np.maximum(np.abs(p).max(1), 1e-8) / 127 for p in lignes]
    entete = json.dumps(
        {"width": LARGEUR, "height": HAUTEUR, "layers": couches, "embedding": DESCRIPTION, "artworks": groupes},
        separators=(",", ":"),
    ).encode()
    entete += b" " * (-len(entete) % 4)
    with open(chemin, "wb") as fichier:
        fichier.write(struct.pack("<I", len(entete)) + entete)
        for valeurs in [*echelles, *(b.detach().cpu().numpy() for b in biais)]:
            fichier.write(valeurs.astype("<f4").tobytes())
        for p, echelle in zip(lignes, echelles):
            fichier.write(np.round(p / echelle[:, None]).astype(np.int8).tobytes())
