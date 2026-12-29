"""Entraîne la lecture du tampon, du numéro et de la langue : écrit public/card-net-<zone>.bin. Voir README.md.

python reconnaissance/entrainer_editions.py [--zones stamp number language] [--minutes 30] [--processus 10] [--examen]
Interrompu, il reprend à la dernière sauvegarde (une par minute) quand on relance la même commande.
"""
import argparse
import multiprocessing
import os
import pathlib
import time
import zlib
from multiprocessing import shared_memory

import cv2
import numpy as np

import cartes
import editions

# Sous Windows, chaque processus qui prépare des exemples relit ce fichier : y charger PyTorch (plusieurs Go réservés
# par processus) épuise la mémoire, et il ne leur sert à rien.
if __name__ != "__mp_main__":
    import torch
    import torch.nn.functional as F

    from reseau import ReseauZone, exporter_zone

    APPAREIL = "cuda" if torch.cuda.is_available() else "cpu"

LOT = 128
# Secondes comptées au plus pour une étape.
ETAPE_MAX = 10
# Une carte sur huit, toutes éditions comprises, n'est jamais montrée quand on mesure (--examen).
PART_EXAMEN = 8
TRANCHES = [(110, 160), (160, 230), (230, 330), (330, 480), (480, 701)]
cv2.setNumThreads(1)
SAUVEGARDES = cartes.RACINE / "data" / "entrainement"


def preparer(fiches, nom, forme, zone, masques, graine, file):
    partage = shared_memory.SharedMemory(name=nom)
    images_nettes = np.ndarray(forme, np.uint8, partage.buf)
    liste = [{**fiche, "zones": {zone: pixels}} for fiche, pixels in zip(fiches, images_nettes)]
    tirage = editions.Tirage(liste, zone, masques)
    r = np.random.default_rng(graine)
    while True:
        images, reponses = zip(*(tirage.exemple(r) for _ in range(LOT)))
        file.put((np.stack(images), np.array(reponses, dtype=np.int64)))


def lots(liste, zone, masques, processus):
    """Lots d'exemples sans fin. Un délai dépassé (processus morts) arrête l'entraînement au lieu de le laisser bloqué."""
    # Une seule copie des images pour tous les processus : une chacun épuisait la mémoire.
    pixels = np.stack([tirage["zones"][zone] for tirage in liste])
    partage = shared_memory.SharedMemory(create=True, size=pixels.nbytes)
    np.ndarray(pixels.shape, pixels.dtype, partage.buf)[:] = pixels
    fiches = [{cle: valeur for cle, valeur in tirage.items() if cle != "zones"} for tirage in liste]
    file = multiprocessing.Queue(processus * 2)
    ouvriers = [multiprocessing.Process(target=preparer, args=(fiches, partage.name, pixels.shape, zone, masques, graine, file), daemon=True) for graine in np.random.SeedSequence().spawn(processus)]
    for ouvrier in ouvriers:
        ouvrier.start()
    try:
        while True:
            images, reponses = file.get(timeout=180)
            yield torch.from_numpy(editions.normaliser(images)), torch.from_numpy(reponses)
    finally:
        for ouvrier in ouvriers:
            ouvrier.terminate()
        partage.close()
        partage.unlink()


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


def chemin_sauvegarde(zone, options):
    return SAUVEGARDES / f"{zone}{'-examen' if options.examen else ''}.pt"


def empreinte(liste, options):
    """Ce qui doit être identique pour reprendre : images, durée, et code qui fabrique les exemples et le réseau."""
    code = b"".join((cartes.RACINE / "reconnaissance" / f).read_bytes() for f in ("editions.py", "reseau.py"))
    return f"{zlib.crc32(code)} {zlib.crc32(repr([(t['image'], t['number']) for t in liste]).encode())} {options.minutes}"


def sauvegarder(chemin, etat):
    # Écrit à côté puis renommé : un arrêt pendant l'écriture laisse la sauvegarde précédente intacte.
    chemin.parent.mkdir(parents=True, exist_ok=True)
    torch.save(etat, chemin.with_suffix(".tmp"))
    os.replace(chemin.with_suffix(".tmp"), chemin)


def entrainer(liste, zone, masques, options):
    questions = editions.QUESTIONS[zone]
    reseau = ReseauZone(editions.ZONES[zone]["pixels"], sum(map(len, questions))).to(APPAREIL)
    optimiseur = torch.optim.AdamW(reseau.parameters(), weight_decay=2e-2)
    chemin, signature = chemin_sauvegarde(zone, options), empreinte(liste, options)
    ecoule, depart, justes = 0.0, 0, []
    if chemin.exists():
        etat = torch.load(chemin, map_location=APPAREIL)
        if etat["signature"] == signature:
            reseau.load_state_dict(etat["reseau"])
            optimiseur.load_state_dict(etat["optimiseur"])
            ecoule, depart = etat["ecoule"], etat["etape"]
            print(f"{zone} : reprise à {ecoule / 60:.1f} min, étape {depart}", flush=True)
        else:
            print(f"{zone} : images, durée ou code changés depuis la sauvegarde, on repart du début", flush=True)
    if ecoule / 60 >= options.minutes:
        return reseau.cpu().eval()
    precedent = derniere = None
    for etape, (images, attendus) in enumerate(lots(liste, zone, masques, options.processus), depart):
        # Le temps compte à partir du premier lot : le démarrage des processus n'est pas de l'entraînement.
        maintenant = time.time()
        derniere = derniere or maintenant
        # Une étape dure moins d'une seconde : un long trou est une mise en veille du PC, pas de l'entraînement.
        ecoule += min(maintenant - (precedent or maintenant), ETAPE_MAX)
        precedent = maintenant
        avancement = ecoule / 60 / options.minutes
        if avancement >= 1 or maintenant - derniere > 60:
            derniere = maintenant
            etat = {"signature": signature, "reseau": reseau.state_dict(), "optimiseur": optimiseur.state_dict(), "ecoule": ecoule, "etape": etape}
            sauvegarder(chemin, etat)
        if avancement >= 1:
            break
        for groupe in optimiseur.param_groups:
            groupe["lr"] = float(3e-3 * min(1, (etape + 1) / 200) * (0.5 + 0.5 * np.cos(np.pi * avancement)) + 1e-5)
        images, attendus = images.to(APPAREIL), attendus.to(APPAREIL)
        notes = decouper(reseau(images), zone)
        # Aucune marge ici : la sûreté du réseau doit rester une vraie probabilité, elle est comparée à d'autres indices.
        perte = sum(F.cross_entropy(n, attendus[:, i]) for i, n in enumerate(notes))
        optimiseur.zero_grad()
        perte.backward()
        optimiseur.step()
        justes.append(torch.stack([(n.argmax(1) == attendus[:, i]) | (attendus[:, i] == editions.IGNOREE) for i, n in enumerate(notes)]).all(0).float().mean())
        if etape % 200 == 199:
            print(f"{zone} {ecoule / 60:.1f} min, étape {etape + 1} : {torch.stack(justes[-200:]).mean():.1%}", flush=True)
    return reseau.cpu().eval()


def main():
    options = argparse.ArgumentParser(description=__doc__)
    options.add_argument("--minutes", type=float, default=30, help="par réseau")
    options.add_argument("--zones", nargs="+", choices=list(editions.ZONES), default=list(editions.ZONES))
    options.add_argument("--processus", type=int, default=10, help="processus qui préparent les exemples")
    options.add_argument("--examen", action="store_true", help="mesure sur des cartes jamais vues, sans rien écrire")
    options.add_argument("--reelles", type=pathlib.Path, help="annonces corrigées (data/annonces) à mêler aux images du catalogue")
    options.add_argument("--sauf", nargs="+", default=[], help="annonces à ne pas montrer, pour mesurer dessus")
    options.add_argument("--sortie", type=pathlib.Path, default=cartes.RACINE / "public", help="dossier des réseaux écrits")
    options = options.parse_args()

    torch.set_num_threads(max(1, (os.cpu_count() or 2) // 2 - 2))
    liste = editions.lire_zones(editions.tirages())
    masques = editions.calques(liste)
    jamais_vus = [t for t in liste if zlib.crc32(t["carte"].encode()) % PART_EXAMEN == 0]
    vus = [t for t in liste if t not in jamais_vus] if options.examen else liste
    reelles = editions.lire_reelles(options.reelles, liste, options.sauf) if options.reelles else []
    print(f"{len(vus)} images et {len(reelles)} vraies photos montrées, {len(jamais_vus) if options.examen else 0} gardées pour l'examen, {APPAREIL}", flush=True)
    for zone in options.zones:
        reseau = entrainer(vus + reelles, zone, masques, options)
        if options.examen:
            examiner(reseau, jamais_vus, zone)
            continue
        entete = {
            "zone": editions.ZONES[zone],
            "questions": editions.QUESTIONS[zone],
            "answers": {t["image"]: t[zone] for t in liste},
        }
        sortie = options.sortie / f"card-net-{zone}.bin"
        exporter_zone(reseau, entete, sortie)
        print(f"{sortie} écrit ({sortie.stat().st_size / 1e6:.2f} Mo).", flush=True)
    # Seulement quand toutes les zones sont finies : un arrêt pendant la deuxième ne refait pas la première.
    for zone in options.zones:
        chemin_sauvegarde(zone, options).unlink()


if __name__ == "__main__":
    main()
