// Complète un deck avec la collection du joueur : chaque exemplaire qui lui manque est retiré, puis remplacé un
// par un par la carte possédée (permise avec ces Legends) qui gagne le plus de parties contre les adversaires.
// Mêmes graines pour tous les candidats d'une étape : les écarts mesurent la carte, pas le tirage.
import { countsOf, expand } from "../decks";
import type { DeckList } from "../engine";
import { vsTasks, type Defs, type Plafond } from "../etude/commun";
import type { GreedyOptions } from "../ia";
import type { Pool } from "../pool";
import { ownedAllowed } from "../recherche/regles";
import { tauxParties } from "../resultats";
import { r1 } from "./analyses";

export type Remplacement = { etape: number; manquante: string; remplacant: string; victoires: number; options: { carte: string; victoires: number }[] };

/** Exemplaires du deck au-delà de la collection, par carte (vide si le joueur a tout). */
export function exemplairesManquants(deck: DeckList, plafond: Plafond): Record<string, number> {
  return Object.fromEntries(
    Object.entries(countsOf(deck))
      .map(([c, n]) => [c, n - plafond(c)] as const)
      .filter(([, k]) => k > 0),
  );
}

export async function completerDeck(pool: Pool, defs: Defs, deck: DeckList, field: DeckList[], w: GreedyOptions, plafond: Plafond, parties: number, log: (s: string) => void) {
  const manque = exemplairesManquants(deck, plafond);
  const aRemplacer = Object.entries(manque).flatMap(([c, k]) => Array<string>(k).fill(c));
  if (aRemplacer.length === 0) return { deck, remplacements: [] as Remplacement[] };
  const name = (c: string) => defs.get(c)?.name ?? c;
  const counts = countsOf(deck);
  for (const [c, k] of Object.entries(manque)) if ((counts[c] -= k) <= 0) delete counts[c];
  log(`  exemplaires manquants : ${aRemplacer.map(name).join(", ")}`);
  const remplacements: Remplacement[] = [];
  for (const [i, manquante] of aRemplacer.entries()) {
    const candidats = ownedAllowed(defs, deck.legends, plafond).filter((c) => (counts[c] ?? 0) < plafond(c));
    const notes: { code: string; victoires: number }[] = [];
    for (const code of candidats) {
      const essai = { ...deck, cards: expand({ ...counts, [code]: (counts[code] ?? 0) + 1 }) };
      const ms = await pool.runMatches(field.flatMap((r) => vsTasks(essai, r, parties, w, `completer-${i}`)));
      notes.push({ code, victoires: r1(100 * tauxParties(ms)) });
    }
    notes.sort((a, b) => b.victoires - a.victoires);
    const choix = notes[0];
    counts[choix.code] = (counts[choix.code] ?? 0) + 1;
    remplacements.push({ etape: i + 1, manquante: name(manquante), remplacant: name(choix.code), victoires: choix.victoires, options: notes.slice(0, 5).map((x) => ({ carte: name(x.code), victoires: x.victoires })) });
    log(`  ${i + 1}/${aRemplacer.length} : ${name(manquante)} → ${name(choix.code)} (${choix.victoires} % ; ensuite ${notes.slice(1, 4).map((x) => `${name(x.code)} ${x.victoires} %`).join(", ")})`);
  }
  return { deck: { ...deck, cards: expand(counts) }, remplacements };
}
