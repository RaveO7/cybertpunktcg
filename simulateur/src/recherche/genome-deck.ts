// Génome d'un deck pour la recherche génétique : trois Legends fixes et les comptes de cartes. Chaque opération
// (deck initial, croisement, mutation) se termine par une réparation : le deck reste toujours dans les règles.
import type { Plafond } from "../etude/commun";
import { DECK_RULES } from "../regles-deck";
import type { DeckList } from "../engine";
import type { CardDef } from "../types";
import { repair, type Counts } from "./regles";

type Defs = Map<string, CardDef>;
export type DeckGenome = { legends: string[]; counts: Counts };

/** Exemplaires de chaque carte dans les decks méta : guide le tirage des decks initiaux et des ajouts. */
export function cardPopularity(decks: DeckList[]): Map<string, number> {
  const pop = new Map<string, number>();
  for (const d of decks) for (const c of d.cards) pop.set(c, (pop.get(c) ?? 0) + 1);
  return pop;
}

// Courbe de coût visée : surtout des cartes à 3-4, peu de cartes à 7+.
function curveFactor(cost: number | null) {
  if (cost === null || cost <= 2) return 1;
  if (cost <= 4) return 1.2;
  if (cost <= 6) return 0.8;
  return 0.4;
}

function weightedPick(codes: string[], weight: (c: string) => number, rng: () => number) {
  const ws = codes.map(weight);
  let r = rng() * ws.reduce((s, w) => s + w, 0);
  for (let i = 0; i < codes.length; i++) if ((r -= ws[i]) <= 0) return codes[i];
  return codes[codes.length - 1];
}

/** `plafond` : exemplaires utilisables par carte (3, ou ceux de la collection du joueur). */
export type DeckContext = { defs: Defs; allowed: string[]; popularity: Map<string, number>; plafond: Plafond };

const weightOf = (ctx: DeckContext) => (c: string) => (1 + (ctx.popularity.get(c) ?? 0)) * curveFactor((ctx.defs.get(c) as CardDef).cost);

function addOne(counts: Counts, ctx: DeckContext, rng: () => number) {
  const open = ctx.allowed.filter((c) => (counts[c] ?? 0) < Math.min(DECK_RULES.maxCopies, ctx.plafond(c)));
  if (open.length === 0) return;
  const c = weightedPick(open, weightOf(ctx), rng);
  counts[c] = (counts[c] ?? 0) + 1;
}

function removeOne(counts: Counts, rng: () => number) {
  const present = Object.keys(counts);
  const c = present[Math.floor(rng() * present.length)];
  if (--counts[c] === 0) delete counts[c];
}

const total = (counts: Counts) => Object.values(counts).reduce((s, n) => s + n, 0);

/** Deck initial de 40 cartes, tiré parmi les cartes permises selon leur présence au méta et leur coût. */
export function initialDeck(ctx: DeckContext, rng: () => number): Counts {
  const counts: Counts = {};
  while (total(counts) < DECK_RULES.minCards) addOne(counts, ctx, rng);
  return repair(counts, ctx.allowed, rng, ctx.plafond);
}

/** Croisement de deux decks du même trio : chaque carte prend le compte de l'un des parents. */
export function crossoverDecks(a: Counts, b: Counts, ctx: DeckContext, rng: () => number): Counts {
  const child: Counts = {};
  for (const c of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const n = rng() < 0.5 ? (a[c] ?? 0) : (b[c] ?? 0);
    if (n > 0) child[c] = n;
  }
  return repair(child, ctx.allowed, rng, ctx.plafond);
}

/** Une à trois mutations : échange d'une carte, exemplaire en plus ou en moins (taille libre de 40 à 50). */
export function mutateDeck(counts: Counts, ctx: DeckContext, rng: () => number): Counts {
  const out = { ...counts };
  const ops = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < ops; i++) {
    const r = rng();
    if (r < 0.6) {
      removeOne(out, rng);
      addOne(out, ctx, rng);
    } else if (r < 0.8 && total(out) < DECK_RULES.maxCards) addOne(out, ctx, rng);
    else if (total(out) > DECK_RULES.minCards) removeOne(out, rng);
  }
  return repair(out, ctx.allowed, rng, ctx.plafond);
}

export const toDeckList = (g: DeckGenome, name: string): DeckList => ({ name, legends: g.legends, cards: Object.entries(g.counts).flatMap(([c, n]) => Array<string>(n).fill(c)) });
