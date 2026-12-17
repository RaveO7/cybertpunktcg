// Règles de construction appliquées pendant la recherche : contrôle rapide et réparation (constantes et légalité :
// regles-deck.ts).
import { DECK_RULES, isLegal } from "../regles-deck";
import { UNSUPPORTED } from "../cards";
import type { Plafond } from "../etude/commun";
import type { CardDef } from "../types";

type Defs = Map<string, CardDef>;
export type Counts = Record<string, number>;

/** Carte que le simulateur peut proposer : active, légale, du jeu principal et codée par le moteur. */
export function isPlayable(card: { code: string; isActive: boolean; legality: string | null }) {
  return card.isActive && isLegal(card) && card.code.startsWith("cb-") && !UNSUPPORTED.has(card.code);
}

/** RAM disponible par couleur : somme des RAM des Legends de cette couleur. */
function ramLimits(defs: Defs, legends: string[]) {
  const limits = new Map<string, number>();
  for (const code of legends) {
    const d = defs.get(code) as CardDef;
    limits.set(d.color, (limits.get(d.color) ?? 0) + d.ram);
  }
  return limits;
}

/** Cartes (hors Legends) permises avec ces Legends : jouables et dans la RAM de leur couleur. */
export function allowedCards(defs: Defs, legends: string[]): string[] {
  const limits = ramLimits(defs, legends);
  return [...defs.values()].filter((d) => d.playable && d.type !== "Legend" && d.ram <= (limits.get(d.color) ?? 0)).map((d) => d.code);
}

/** Cartes permises avec ces Legends dont le joueur a au moins un exemplaire (toutes, sans collection). */
export const ownedAllowed = (defs: Defs, legends: string[], plafond: Plafond) => allowedCards(defs, legends).filter((c) => plafond(c) > 0);

/**
 * Trios de Legends possédés (tous, sans collection) qui permettent un deck d'au moins 40 cartes avec les
 * exemplaires disponibles.
 */
export function possibleTrios(defs: Defs, plafond: Plafond): string[][] {
  return legendTrios(defs).filter(
    (t) => t.every((l) => plafond(l) > 0) && ownedAllowed(defs, t, plafond).reduce((s, c) => s + Math.min(DECK_RULES.maxCopies, plafond(c)), 0) >= DECK_RULES.minCards,
  );
}

/** Tous les trios de Legends jouables aux noms distincts, chacun trié par code. */
export function legendTrios(defs: Defs): string[][] {
  const legends = [...defs.values()].filter((d) => d.playable && d.type === "Legend").sort((a, b) => a.code.localeCompare(b.code));
  const trios: string[][] = [];
  for (let i = 0; i < legends.length; i++)
    for (let j = i + 1; j < legends.length; j++)
      for (let k = j + 1; k < legends.length; k++) {
        const t = [legends[i], legends[j], legends[k]];
        if (new Set(t.map((d) => d.name)).size === DECK_RULES.legends) trios.push(t.map((d) => d.code));
      }
  return trios;
}

/**
 * Remet des comptes dans les règles : cartes permises seulement, au plus `plafond(carte)` exemplaires (3, ou ceux
 * de la collection du joueur), 40 à 50 cartes.
 */
export function repair(counts: Counts, allowed: string[], rng: () => number, plafond: Plafond): Counts {
  const ok = new Set(allowed);
  const out: Counts = {};
  for (const [c, n] of Object.entries(counts)) if (ok.has(c) && n > 0) out[c] = Math.min(n, DECK_RULES.maxCopies, plafond(c));
  for (const c of Object.keys(out)) if (out[c] === 0) delete out[c];
  let total = Object.values(out).reduce((s, n) => s + n, 0);
  while (total < DECK_RULES.minCards) {
    const open = allowed.filter((c) => (out[c] ?? 0) < Math.min(DECK_RULES.maxCopies, plafond(c)));
    if (open.length === 0) throw new Error(`Trop peu de cartes permises (${allowed.length}) pour un deck de ${DECK_RULES.minCards}`);
    const c = open[Math.floor(rng() * open.length)];
    out[c] = (out[c] ?? 0) + 1;
    total++;
  }
  while (total > DECK_RULES.maxCards) {
    const present = Object.keys(out);
    const c = present[Math.floor(rng() * present.length)];
    if (--out[c] === 0) delete out[c];
    total--;
  }
  return out;
}
