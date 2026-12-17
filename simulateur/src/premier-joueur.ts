// Choix du perdant d'une partie de Bo3 : commencer la suivante ou laisser commencer le vainqueur. Il prend la
// place qui gagne le plus souvent, mesurée entre les decks méta avec l'IA rapide en place
// (`npm run sim -- premier-joueur`) et écrite dans premier-joueur.json, lu par les fils de calcul.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { rapide } from "./agents";
import type { DeckList } from "./engine";
import type { GreedyOptions } from "./ia";
import type { Pool } from "./pool";
import { points } from "./resultats";
import type { PlayerId } from "./types";
import type { Task } from "./worker";

/**
 * Parties ou matchs par paires miroirs : même graine (même tirage) et premier joueur de la partie 1 inversé, pour
 * que la chance de commencer s'annule dans chaque paire. `k` : indice de la paire, à mettre dans la graine.
 */
export const miroir = (i: number) => ({ k: i >> 1, first: (i % 2) as PlayerId });

const FICHIER = path.join(__dirname, "premier-joueur.json");

const mesureSchema = z.object({ tauxPremier: z.number(), parties: z.number(), date: z.string() });
export type MesurePremier = z.infer<typeof mesureSchema>;

let enCache: MesurePremier | null = null;

export function lireMesure(): MesurePremier {
  enCache ??= mesureSchema.parse(JSON.parse(readFileSync(FICHIER, "utf8")));
  return enCache;
}

/** Le perdant commence-t-il la partie suivante ? Oui si le premier joueur gagne plus d'une partie sur deux. */
export const perdantCommence = () => lireMesure().tauxPremier > 0.5;

/** Part des parties gagnées par le premier joueur : chaque paire de decks, `parParPaire` parties en paires miroirs. */
export async function mesurerPremier(pool: Pool, decks: DeckList[], ia: GreedyOptions, parParPaire: number): Promise<MesurePremier> {
  const spec = rapide(ia);
  const tasks: Task[] = [];
  for (let a = 0; a < decks.length; a++)
    for (let b = a + 1; b < decks.length; b++)
      for (let i = 0; i < parParPaire; i++) {
        const { k, first } = miroir(i);
        tasks.push({ decks: [decks[a], decks[b]], seed: 900_000 + a * 10_000 + b * 100 + k, agents: [spec, spec], first });
      }
  const res = await pool.run(tasks);
  const taux = res.reduce((s, r) => s + points(r.winner, r.first), 0) / res.length;
  return { tauxPremier: taux, parties: res.length, date: new Date().toISOString() };
}

export function ecrireMesure(m: MesurePremier) {
  writeFileSync(FICHIER, JSON.stringify(m, null, 1));
  enCache = m;
}
