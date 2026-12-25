"""Entraîne la lecture du tampon et du numéro : écrit public/card-net-stamp.bin et public/card-net-number.bin. Voir README.md.

python reconnaissance/entrainer_editions.py [--zones stamp number] [--minutes 30] [--processus 10] [--examen]
"""
import argparse
import os
import time
import zlib

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from torch.utils.data import DataLoader, IterableDataset, get_worker_info

import cartes
import editions
from reseau import ReseauZone, exporter_zone

LOT = 128
# Une carte sur huit, toutes éditions comprises, n'est jamais montrée quand on mesure (--examen).
PART_EXAMEN = 8
TRANCHES = [(110, 160), (160, 230), (230, 330), (330, 480), (480, 701)]
cv2.setNumThreads(1)


class Exemples(IterableDataset):
    def __init__(self, liste, zone, masques):
        self.tirage = editions.Tirage(liste, zone, masques)

    def __iter__(self):
        r = np.random.default_rng(get_worker_info().seed)
        while True:
            images, reponses = zip(*(self.tirage.exemple(r) for _ in range(LOT)))
            yield torch.from_numpy(editions.normaliser(np.stack(images))), torch.tensor(reponses)


def decouper(notes, zone):
    return notes.split([len(q) for q in editions.QUESTIONS[zone]], 1)


def examiner(reseau, liste, zone):
    """Vraies images du catalogue jamais vues, abîmées : justesse par taille de carte, et quand le réseau se dit sûr."""
    r = np.random.default_rng(1)
    images, attendus, largeurs = [], [], []
    for tirage in liste * 12:
        image, largeur = editions.photographier(tirage["zones"][zone], zone, r)
        images.append(image), attendus.append(tirage[zone]), largeurs.append(largeur)
    with torch.no_grad():
        reponses = [F.softmax(n, 1).max(1) for n in decouper(reseau(torch.from_numpy(editions.normaliser(np.stack(images)))), zone)]
    surete = torch.stack([v for v, _ in reponses]).prod(0).numpy()
    justes = (torch.stack([i for _, i in reponses], 1) == torch.tensor(attendus)).numpy()
    tout, largeurs = justes.all(1), np.array(largeurs)
    for bas, haut in TRANCHES:
        t = (largeurs >= bas) & (largeurs < haut)
        sur = t & (surete > 0.9)
        premiere = justes[t, 0].mean()
        print(f"  {bas}-{haut} px : tout juste {tout[t].mean():.1%}, 1re réponse {premiere:.1%} ; sûr de lui {sur.sum() / t.sum():.0%} des fois, alors juste à {tout[sur].mean() if sur.any() else 0:.1%}")
    if zone == "stamp":
        poses = np.array(attendus)[:, 0] > 0
        print(f"  cartes tamponnées : {tout[poses].mean():.1%} ; sans tampon : {tout[~poses].mean():.1%}")


def entrainer(liste, zone, masques, options):
    questions = editions.QUESTIONS[zone]
    reseau = ReseauZone(editions.ZONES[zone]["pixels"], sum(map(len, questions)))
    optimiseur = torch.optim.AdamW(reseau.parameters(), weight_decay=2e-2)
    debut, justes = time.time(), []
    for etape, (images, attendus) in enumerate(DataLoader(Exemples(liste, zone, masques), batch_size=None, num_workers=options.processus, prefetch_factor=4)):
        avancement = (time.time() - debut) / 60 / options.minutes
        if avancement >= 1:
            break
        for groupe in optimiseur.param_groups:
            groupe["lr"] = 3e-3 * min(1, (etape + 1) / 200) * (0.5 + 0.5 * np.cos(np.pi * avancement)) + 1e-5
        notes = decouper(reseau(images), zone)
        # Aucune marge ici : la sûreté du réseau doit rester une vraie probabilité, elle est comparée à d'autres indices.
        perte = sum(F.cross_entropy(n, attendus[:, i]) for i, n in enumerate(notes))
        optimiseur.zero_grad()
        perte.backward()
        optimiseur.step()
        justes.append(torch.stack([n.argmax(1) == attendus[:, i] for i, n in enumerate(notes)]).all(0).float().mean().item())
        if etape % 200 == 199:
            print(f"{zone} {(time.time() - debut) / 60:.1f} min, étape {etape + 1} : {np.mean(justes[-200:]):.1%}", flush=True)
    return reseau.eval()


def main():
    options = argparse.ArgumentParser(description=__doc__)
    options.add_argument("--minutes", type=float, default=30, help="par réseau")
    options.add_argument("--zones", nargs="+", choices=list(editions.ZONES), default=list(editions.ZONES))
    options.add_argument("--processus", type=int, default=10, help="processus qui préparent les exemples")
    options.add_argument("--examen", action="store_true", help="mesure sur des cartes jamais vues, sans rien écrire")
    options = options.parse_args()

    torch.set_num_threads(max(1, (os.cpu_count() or 2) // 2 - 2))
    liste = editions.lire_zones(editions.tirages())
    masques = editions.calques(liste)
    jamais_vus = [t for t in liste if zlib.crc32(t["carte"].encode()) % PART_EXAMEN == 0]
    vus = [t for t in liste if t not in jamais_vus] if options.examen else liste
    print(f"{len(vus)} images montrées, {len(jamais_vus) if options.examen else 0} gardées pour l'examen", flush=True)
    for zone in options.zones:
        reseau = entrainer(vus, zone, masques, options)
        if options.examen:
            examiner(reseau, jamais_vus, zone)
            continue
        entete = {
            "zone": editions.ZONES[zone],
            "questions": editions.QUESTIONS[zone],
            "answers": {t["image"]: t[zone] for t in liste},
        }
        sortie = cartes.RACINE / "public" / f"card-net-{zone}.bin"
        exporter_zone(reseau, entete, sortie)
        print(f"{sortie} écrit ({sortie.stat().st_size / 1e6:.2f} Mo).", flush=True)


if __name__ == "__main__":
    main()
