// Mains de départ : parties appariées garder / mulligan sur les mêmes mains initiales.
import { rapide } from "../agents";
import { mulberry32, shuffle, type DeckList } from "../engine";
import { handCategory, handFeatures, type GreedyOptions } from "../ia";
import type { Pool } from "../pool";
import type { Task } from "../worker";
import { fake, type Defs } from "./commun";

/** Parties appariées : la même main initiale (même graine) jouée en gardant puis en faisant mulligan. */
export async function openingStudy(pool: Pool, defs: Defs, deck: DeckList, field: DeckList[], w: GreedyOptions, hands: number, perHand: number) {
  const rng = mulberry32(424242);
  const tasks: Task[] = [];
  const sampled: string[][] = [];
  for (let h = 0; h < hands; h++) {
    const cards = deck.cards.slice();
    shuffle(cards, rng);
    const hand = cards.slice(0, 6);
    sampled.push(hand);
    for (let k = 0; k < perHand; k++) {
      const rival = field[(h + k) % field.length];
      const seed = 5_000_000 + h * 1000 + k;
      for (const mull of [false, true]) {
        tasks.push({ decks: [deck, rival], seed, agents: [rapide(w), rapide(w)], forceHand: hand, forceMulligan: mull, tag: `${h}:${mull ? "m" : "k"}` });
      }
    }
  }
  const rs = await pool.run(tasks);
  const per = sampled.map((hand) => ({ hand, keep: 0, mull: 0, nk: 0, nm: 0 }));
  for (const r of rs) {
    const [h, kind] = (r.tag ?? "0:k").split(":");
    const row = per[Number(h)];
    const win = r.winner === 0 ? 1 : r.winner === -1 ? 0.5 : 0;
    if (kind === "k") {
      row.keep += win;
      row.nk++;
    } else {
      row.mull += win;
      row.nm++;
    }
  }
  const rows = per.map((x) => {
    const f = handFeatures(fake(defs), x.hand);
    return { hand: x.hand.map((c) => defs.get(c)?.name ?? c), features: f, category: handCategory(f), keepWR: x.keep / x.nk, mullWR: x.mull / x.nm, delta: x.keep / x.nk - x.mull / x.nm };
  });
  const byCat = new Map<string, { n: number; keep: number; mull: number }>();
  for (const r of rows) {
    const c = byCat.get(r.category) ?? { n: 0, keep: 0, mull: 0 };
    c.n++;
    c.keep += r.keepWR;
    c.mull += r.mullWR;
    byCat.set(r.category, c);
  }
  // Effet de chaque carte en main de départ sur l'intérêt de garder (régression simple : moyenne du delta).
  const cardDelta = new Map<string, { n: number; d: number }>();
  for (const r of rows) {
    for (const name of new Set(r.hand)) {
      const c = cardDelta.get(name) ?? { n: 0, d: 0 };
      c.n++;
      c.d += r.delta;
      cardDelta.set(name, c);
    }
  }
  const meanDelta = rows.reduce((s, r) => s + r.delta, 0) / rows.length;
  return {
    hands,
    perHand,
    meanKeep: rows.reduce((s, r) => s + r.keepWR, 0) / rows.length,
    meanMull: rows.reduce((s, r) => s + r.mullWR, 0) / rows.length,
    categories: [...byCat].map(([category, c]) => ({ category, hands: c.n, keepWR: c.keep / c.n, mullWR: c.mull / c.n, delta: (c.keep - c.mull) / c.n })),
    cards: [...cardDelta]
      .map(([name, c]) => ({ name, hands: c.n, delta: c.d / c.n - meanDelta }))
      .sort((a, b) => b.delta - a.delta),
    best: rows.slice().sort((a, b) => b.keepWR - a.keepWR).slice(0, 8),
    worst: rows.slice().sort((a, b) => a.keepWR - b.keepWR).slice(0, 8),
    rows,
  };
}

