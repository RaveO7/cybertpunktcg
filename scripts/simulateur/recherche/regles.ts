// Règles de construction appliquées par le simulateur : les constantes et la légalité viennent de l'app
// (src/lib/deck-rules.ts) ; ici, seulement le contrôle rapide et la réparation pendant la recherche.
import { DECK_RULES, isLegal } from "../../../src/lib/deck-rules";
import { UNSUPPORTED } from "../cards";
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

/** Remet des comptes dans les règles : cartes permises seulement, 3 exemplaires au plus, 40 à 50 cartes. */
export function repair(counts: Counts, allowed: string[], rng: () => number): Counts {
  const ok = new Set(allowed);
  const out: Counts = {};
  for (const [c, n] of Object.entries(counts)) if (ok.has(c) && n > 0) out[c] = Math.min(n, DECK_RULES.maxCopies);
  let total = Object.values(out).reduce((s, n) => s + n, 0);
  while (total < DECK_RULES.minCards) {
    const open = allowed.filter((c) => (out[c] ?? 0) < DECK_RULES.maxCopies);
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
