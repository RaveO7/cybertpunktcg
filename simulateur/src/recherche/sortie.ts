// Écriture du résultat de la recherche pour le tableau de bord : donnees/*.json, visuels.json (avec les images
// des cartes) et resume.json, dans le dossier de sortie.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadCartesRegles } from "../decks";
import { copierImages } from "../guide";
import type { Defs } from "../guide/analyses";
import { construireDonnees, construireVisuels } from "./donnees";
import type { SearchResult } from "./index";

export async function ecrireResultats(r: SearchResult, defs: Defs, o: { out: string; metas: number; scale: number; mode: string; iaVolume: string; iaPubliee: string; cartes: string }) {
  mkdirSync(path.join(o.out, "donnees"), { recursive: true });
  const donnees = construireDonnees(r, { defs, cards: await loadCartesRegles(), metas: o.metas, scale: o.scale, mode: o.mode, iaVolume: o.iaVolume, iaPubliee: o.iaPubliee, cartes: o.cartes });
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
        cartes: o.cartes,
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
