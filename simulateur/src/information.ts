// Information cachée : ce qu'un joueur sait de son adversaire et tirage d'une position compatible avec ce savoir.
// Le joueur voit les zones publiques (terrain, Gear, défausse, Legends révélées) ; la main, l'ordre des pioches
// et les Legends face cachée adverses sont tirés d'une liste supposée : la liste connue (parties 2 et 3 d'un
// Bo3), sinon un deck méta qui contient tout ce qui a été vu, sinon les cartes jouables des couleurs vues.
import { cloneGame, opp, shuffle, type DeckList } from "./engine";
import type { CardDef, GameState, PlayerId } from "./types";

export type Knowledge = { kind: "inconnue" } | { kind: "connue"; liste: DeckList };

/** Deck méta servant d'hypothèse quand la liste adverse est inconnue, pondéré par ses apparitions. */
export type Prior = { legends: string[]; cards: string[]; weight: number };

export type InfoContext = { knowledge: Knowledge; priors: Prior[] };

export const INCONNUE: Knowledge = { kind: "inconnue" };

/** Cartes adverses visibles (hors Legends) et Legends adverses révélées. */
export function publicCards(g: GameState, p: PlayerId): { cards: string[]; legends: string[] } {
  const them = g.players[opp(p)];
  const cards: string[] = [...them.trash];
  for (const u of them.field) {
    if (u.legendSlot === null) cards.push(u.code);
    for (const x of u.gear) cards.push(x.code);
  }
  for (const l of them.legends) for (const x of l.gear) cards.push(x.code);
  const legends = them.legends.filter((l) => l.faceUp || l.zone !== "area").map((l) => l.code);
  return { cards, legends };
}

/** Retire de `from` un exemplaire de chaque carte de `remove` (différence de multiensembles). */
function minus(from: string[], remove: string[]): string[] {
  const left = new Map<string, number>();
  for (const c of remove) left.set(c, (left.get(c) ?? 0) + 1);
  return from.filter((c) => {
    const n = left.get(c) ?? 0;
    if (n === 0) return true;
    left.set(c, n - 1);
    return false;
  });
}

function pickWeighted<T>(items: T[], weight: (x: T) => number, rng: () => number): T {
  const total = items.reduce((s, x) => s + weight(x), 0);
  let r = rng() * total;
  for (const x of items) {
    r -= weight(x);
    if (r <= 0) return x;
  }
  return items[items.length - 1];
}

/** Liste générique : 3 exemplaires de chaque carte jouable des couleurs vues (toutes si rien n'est vu). */
function genericList(defs: Map<string, CardDef>, seen: { cards: string[]; legends: string[] }): Prior {
  const colors = new Set([...seen.cards, ...seen.legends].map((c) => defs.get(c)?.color).filter((c): c is string => !!c));
  const ok = (d: CardDef) => d.playable && (colors.size === 0 || colors.has(d.color));
  const all = [...defs.values()].filter(ok);
  return { legends: all.filter((d) => d.type === "Legend").map((d) => d.code), cards: all.filter((d) => d.type !== "Legend").flatMap((d) => [d.code, d.code, d.code]), weight: 1 };
}

/** Liste supposée de l'adversaire de p, d'après ce que p sait et ce qu'il a vu. */
export function assumedList(g: GameState, p: PlayerId, info: InfoContext, rng: () => number): Prior {
  const seen = publicCards(g, p);
  if (info.knowledge.kind === "connue") return { legends: info.knowledge.liste.legends, cards: info.knowledge.liste.cards, weight: 1 };
  const seenCodes = new Set(seen.cards);
  const compatible = info.priors.filter((d) => seen.legends.every((l) => d.legends.includes(l)) && [...seenCodes].every((c) => d.cards.includes(c)));
  if (compatible.length > 0) return pickWeighted(compatible, (d) => d.weight, rng);
  return genericList(g.defs, seen);
}

/**
 * Copie de la partie vue par p : sa pioche remélangée, la main, le deck et les Legends face cachée de
 * l'adversaire tirés de la liste supposée (nombres de cartes conservés).
 */
export function echantillonner(g: GameState, p: PlayerId, info: InfoContext, rng: () => number): GameState {
  const c = cloneGame(g);
  shuffle(c.players[p].deck, rng);
  const them = c.players[opp(p)];
  const list = assumedList(g, p, info, rng);
  const seen = publicCards(g, p);
  const need = them.hand.length + them.deck.length;
  const pool = minus(list.cards, seen.cards);
  shuffle(pool, rng);
  // Liste plus courte que les cartes cachées (liste générique, side adverse) : complément tiré avec remise.
  const refill = pool.length > 0 ? pool.slice() : list.cards;
  while (pool.length < need) pool.push(refill[Math.floor(rng() * refill.length)]);
  them.hand = pool.slice(0, them.hand.length);
  them.deck = pool.slice(them.hand.length, need);
  const hidden = them.legends.filter((l) => !l.faceUp && l.zone === "area");
  if (hidden.length > 0) {
    let candidates = list.legends.filter((l) => !seen.legends.includes(l));
    if (candidates.length < hidden.length) {
      const extra = genericList(g.defs, seen).legends.filter((l) => !seen.legends.includes(l) && !candidates.includes(l));
      candidates = candidates.concat(extra);
    }
    shuffle(candidates, rng);
    hidden.forEach((l, i) => {
      // Trop peu de Legends candidates : tirage avec remise plutôt que garder le vrai code (fuite d'information).
      if (candidates.length > 0) l.code = candidates[i % candidates.length];
    });
  }
  return c;
}

/** Hypothèses de liste inconnue : decks méta pondérés par leurs apparitions. */
export function priorsOf(decks: (DeckList & { appearances?: number })[]): Prior[] {
  return decks.map((d) => ({ legends: d.legends, cards: d.cards, weight: Math.max(1, d.appearances ?? 1) }));
}
