// Écriture du résultat de la recherche pour le tableau de bord : donnees/*.json, visuels.json (avec les images
// des cartes) et resume.json, dans le dossier de sortie.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadCatalog } from "../../../src/lib/catalog";
import { prisma } from "../../../src/lib/prisma";
import { copierImages } from "../guide";
import type { Defs } from "../guide/analyses";
import { construireDonnees, construireVisuels } from "./donnees";
import type { SearchResult } from "./index";

export async function ecrireResultats(r: SearchResult, defs: Defs, o: { out: string; metas: number; scale: number; mode: string; iaVolume: string; iaPubliee: string }) {
  mkdirSync(path.join(o.out, "donnees"), { recursive: true });
  // Cartes de l'app (CardDTO, cartes actives) indexées par le code du simulateur.
  const [catalog, codes] = await Promise.all([loadCatalog(), prisma.card.findMany({ select: { id: true, code: true } })]);
  const codeOf = new Map(codes.map((c) => [c.id, c.code]));
  const cards = new Map(catalog.cards.map((c) => [codeOf.get(c.id) as string, { ...c, id: codeOf.get(c.id) as string }]));
  const donnees = construireDonnees(r, { defs, cards, metas: o.metas, scale: o.scale, mode: o.mode, iaVolume: o.iaVolume, iaPubliee: o.iaPubliee });
  for (const [k, rows] of Object.entries(donnees)) writeFileSync(path.join(o.out, "donnees", `${k}.json`), JSON.stringify(rows));
  const { codes: shown, ...page } = construireVisuels(r, defs);
  // Images d'un lancement précédent dans le même dossier : retirées, pour n'envoyer que celles affichées.
  rmSync(path.join(o.out, "images"), { recursive: true, force: true });
  const { images, manquantes } = await copierImages(shown, o.out);
  writeFileSync(path.join(o.out, "visuels.json"), JSON.stringify({ ...page, cards: images }, null, 1));
  writeFileSync(
    path.join(o.out, "resume.json"),
    JSON.stringify(
      {
        date: new Date().toISOString(),
        echelle: o.scale,
        mode: o.mode,
        ia_volume: o.iaVolume,
        ia_publiee: o.iaPubliee,
        trios: r.trios.length,
        meilleur_deck: r.winner.genome.legends.map((c) => defs.get(c)?.name ?? c),
        victoires: Math.round(r.winner.score * 10) / 10,
        matchs_validation: r.winner.matchs,
        images_manquantes: manquantes,
        jeux_de_donnees: Object.keys(donnees),
      },
      null,
      1,
    ),
  );
  return Object.keys(donnees).length;
}
