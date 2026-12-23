"""Entraîne le réseau des cartes floues et écrit public/card-net.bin. Voir README.md.

python reconnaissance/entrainer.py [--minutes 20] [--processus 2] [--reprendre]
"""
import argparse
import os
import time

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from torch.utils.data import DataLoader, IterableDataset, get_worker_info

import cartes
from reseau import Reseau, exporter

SORTIE = cartes.RACINE / "public" / "card-net.bin"
POIDS = cartes.RACINE / "data" / "card-net.pt"
LOT = 96
# Dès le début : sous Linux, les processus d'exemples se figent si OpenCV a déjà lancé ses propres fils.
cv2.setNumThreads(1)
# Part d'un lot prise dans les cartes corrigées, quand il y en a.
PART_CORRECTIONS = 0.2


class Exemples(IterableDataset):
    def __init__(self, groupes, corrections):
        self.cartes = [[cartes.lire_carte(image) for image in groupe] for groupe in groupes]
        self.toutes = [carte for groupe in self.cartes for carte in groupe]
        self.corrections = corrections

    def _exemple(self, r):
        if self.corrections and r.random() < PART_CORRECTIONS:
            morceau, groupe = self.corrections[r.integers(len(self.corrections))]
            return cartes.varier_correction(morceau, r), groupe
        groupe = r.integers(len(self.cartes))
        carte = self.cartes[groupe][r.integers(len(self.cartes[groupe]))]
        return cartes.abimer_carte(carte, self.toutes, r), groupe

    def __iter__(self):
        r = np.random.default_rng(get_worker_info().seed)
        while True:
            images, groupes = zip(*(self._exemple(r) for _ in range(LOT)))
            yield torch.from_numpy(cartes.normaliser(np.stack(images))), torch.tensor(groupes)


def examiner(reseau, examen, appareil):
    """Part des cartes corrigées gardées à part (jamais vues à l'entraînement) retrouvées du premier coup."""
    images = torch.from_numpy(cartes.normaliser(np.stack([cartes.cadrer(morceau) for morceau, _ in examen])))
    with torch.no_grad():
        trouves = reseau(images.to(appareil)).argmax(1).cpu()
    return (trouves == torch.tensor([groupe for _, groupe in examen])).float().mean().item()


def main():
    options = argparse.ArgumentParser(description=__doc__)
    options.add_argument("--minutes", type=float, default=20)
    options.add_argument("--processus", type=int, default=2, help="processus qui préparent les exemples")
    options.add_argument("--reprendre", action="store_true", help="part du dernier entraînement (mêmes cartes seulement)")
    options = options.parse_args()

    # Un cœur laissé aux exemples : à égalité avec eux, le calcul va deux fois moins vite.
    torch.set_num_threads(max(1, (os.cpu_count() or 2) - 1))
    appareil = "cuda" if torch.cuda.is_available() else "cpu"
    groupes = cartes.illustrations()
    corrections, examen = cartes.lire_corrections({image: i for i, groupe in enumerate(groupes) for image in groupe})
    print(f"{len(groupes)} dessins, {sum(map(len, groupes))} images, {len(corrections)} corrections (+ {len(examen)} pour l'examen), {appareil}", flush=True)

    reseau = Reseau(len(groupes)).to(appareil)
    if options.reprendre:
        reseau.load_state_dict(torch.load(POIDS, map_location=appareil))
    optimiseur = torch.optim.AdamW(reseau.parameters(), weight_decay=2e-2)
    debut, justes = time.time(), []
    for etape, (images, attendus) in enumerate(DataLoader(Exemples(groupes, corrections), batch_size=None, num_workers=options.processus, prefetch_factor=4)):
        avancement = (time.time() - debut) / 60 / options.minutes
        if avancement >= 1:
            break
        for groupe in optimiseur.param_groups:
            groupe["lr"] = 3e-3 * min(1, (etape + 1) / 200) * (0.5 + 0.5 * np.cos(np.pi * avancement)) + 1e-5
        images, attendus = images.to(appareil), attendus.to(appareil)
        scores = reseau(images)
        # Marge sur la bonne réponse, de plus en plus grande : les dessins proches s'écartent.
        marge = F.one_hot(attendus, scores.shape[1]) * 0.15 * min(1, avancement * 4)
        perte = F.cross_entropy((scores - marge) * 24, attendus)
        optimiseur.zero_grad()
        perte.backward()
        optimiseur.step()
        justes.append((scores.argmax(1) == attendus).float().mean().item())
        if etape % 200 == 199:
            print(f"{(time.time() - debut) / 60:.1f} min, étape {etape + 1} : {np.mean(justes[-200:]):.1%} de bonnes réponses", flush=True)
            POIDS.parent.mkdir(exist_ok=True)
            torch.save(reseau.state_dict(), POIDS)

    reseau.eval()
    if examen:
        print(f"Examen sur {len(examen)} cartes corrigées jamais vues : {examiner(reseau, examen, appareil):.1%}")
    torch.save(reseau.state_dict(), POIDS)
    exporter(reseau, groupes, SORTIE)
    print(f"{SORTIE} écrit ({SORTIE.stat().st_size / 1e6:.1f} Mo).")


if __name__ == "__main__":
    main()
