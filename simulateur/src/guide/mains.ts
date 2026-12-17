// Mains de départ de la version étudiée, en parties appariées : chaque main tirée est jouée gardée puis
// après mulligan avec les mêmes graines, contre tout le méta puis adversaire par adversaire.
import { rapide } from "../agents";
import type { MetaDeck } from "../decks";
import { mulberry32, shuffle, type DeckList } from "../engine";
import type { GreedyOptions } from "../ia";
import type { Pool } from "../pool";
import { miroir } from "../premier-joueur";
import type { Task } from "../worker";
import { handType, r1, win, type Defs } from "./analyses";

const ORDRE_TYPES = ["0 Unit", "Units chères seulement (5+)", "1 seule Unit (≤4)", "2-3 Units dont 1+ à ≤4", "4+ Units"];
const avg = (xs: number[]) => r1(xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length));

export type MainJouee = { codes: string[]; main: string; type: string; garder: number; mulligan: number; ecart_pts: number };

/** Intérêt de garder une main selon chaque carte qu'elle contient, comparé à la moyenne des mains.
 * Part des codes et non du texte de la main : un nom de carte peut contenir une virgule (« Three Mouths, One Desire »). */
export function interetParCarte(defs: Defs, rows: Pick<MainJouee, "codes" | "ecart_pts">[]) {
  const meanD = rows.reduce((s, r) => s + r.ecart_pts, 0) / rows.length;
  const byCard = new Map<string, number[]>();
  for (const r of rows) for (const c of new Set(r.codes.map((code) => defs.get(code)?.name ?? code))) byCard.set(c, [...(byCard.get(c) ?? []), r.ecart_pts]);
  return [...byCard].map(([carte, ds]) => ({ carte, mains: ds.length, interet_garder_pts: r1(ds.reduce((a, b) => a + b, 0) / ds.length - meanD) })).sort((a, b) => b.interet_garder_pts - a.interet_garder_pts);
}

export async function openingStudy(pool: Pool, defs: Defs, deck: DeckList, field: DeckList[], w: GreedyOptions, hands: number, perHand: number) {
  const rng = mulberry32(515151);
  const tasks: Task[] = [];
  const sampled: string[][] = [];
  for (let h = 0; h < hands; h++) {
    const cards = deck.cards.slice();
    shuffle(cards, rng);
    const hand = cards.slice(0, 6);
    sampled.push(hand);
    for (let k = 0; k < perHand; k++) {
      const seed = 6_000_000 + h * 1000 + k;
      for (const mull of [false, true])
        tasks.push({ decks: [deck, field[(h + k) % field.length]], seed, agents: [rapide(w), rapide(w)], forceHand: hand, forceMulligan: mull, tag: `${h}:${mull ? "m" : "k"}` });
    }
  }
  const per = sampled.map(() => ({ keep: 0, mull: 0, nk: 0, nm: 0 }));
  for (const r of await pool.run(tasks)) {
    const [h, kind] = (r.tag ?? "0:k").split(":");
    const row = per[Number(h)];
    if (kind === "k") {
      row.keep += win(r);
      row.nk++;
    } else {
      row.mull += win(r);
      row.nm++;
    }
  }
  const rows: MainJouee[] = sampled.map((hand, i) => {
    const x = per[i];
    return {
      codes: hand,
      main: hand.map((c) => defs.get(c)?.name ?? c).sort().join(", "),
      type: handType(defs, hand),
      garder: r1((100 * x.keep) / x.nk),
      mulligan: r1((100 * x.mull) / x.nm),
      ecart_pts: r1(100 * (x.keep / x.nk - x.mull / x.nm)),
    };
  });
  const types = ORDRE_TYPES.map((type) => rows.filter((r) => r.type === type))
    .filter((set) => set.length > 0)
    .map((set) => {
      const d = avg(set.map((r) => r.ecart_pts));
      return { type: set[0].type, mains: set.length, part: r1((100 * set.length) / rows.length), garder: avg(set.map((r) => r.garder)), mulligan: avg(set.map((r) => r.mulligan)), ecart_pts: d, verdict: d > 1 ? "garder" : d < -1 ? "mulligan" : "au choix" };
    });
  const cartes = interetParCarte(defs, rows);
  const sorted = rows.slice().sort((a, b) => b.garder - a.garder);
  return { rows, types, cartes, meilleures: sorted.slice(0, 8), pires: sorted.slice(-8).reverse() };
}

export async function mulliganByOpp(pool: Pool, defs: Defs, deck: DeckList, metas: MetaDeck[], w: GreedyOptions, hands: number, perHand: number) {
  const tasks: Task[] = [];
  const meta: { opp: string; type: string }[] = [];
  metas.forEach((m, mi) => {
    const rng = mulberry32(777 + mi);
    for (let h = 0; h < hands; h++) {
      const cards = deck.cards.slice();
      shuffle(cards, rng);
      const hand = cards.slice(0, 6);
      for (let i = 0; i < perHand; i++) {
        const { k, first } = miroir(i);
        const seed = 9_000_000 + mi * 100_000 + h * 10 + k;
        for (const mull of [false, true])
          tasks.push({ decks: [deck, m], seed, agents: [rapide(w), rapide(w)], forceHand: hand, forceMulligan: mull, first, tag: String(meta.length) });
        meta.push({ opp: m.archetype, type: handType(defs, hand) });
      }
    }
  });
  const rs = await pool.run(tasks);
  const agg = new Map<string, { n: number; k: number; m: number; nf: number; kf: number; mf: number; ns: number; ks: number; ms: number }>();
  for (let i = 0; i < rs.length; i += 2) {
    const keep = rs[i];
    const mull = rs[i + 1];
    const { opp, type } = meta[Number(keep.tag)];
    for (const key of [`${opp}|${type}`, `Tous|${type}`]) {
      const a = agg.get(key) ?? { n: 0, k: 0, m: 0, nf: 0, kf: 0, mf: 0, ns: 0, ks: 0, ms: 0 };
      a.n++;
      a.k += win(keep);
      a.m += win(mull);
      if (keep.first === 0) {
        a.nf++;
        a.kf += win(keep);
        a.mf += win(mull);
      } else {
        a.ns++;
        a.ks += win(keep);
        a.ms += win(mull);
      }
      agg.set(key, a);
    }
  }
  return [...agg]
    .map(([key, a]) => {
      const [adversaire, type] = key.split("|");
      const d = (100 * (a.k - a.m)) / a.n;
      return {
        adversaire,
        type,
        parties: a.n,
        garder: r1((100 * a.k) / a.n),
        mulligan: r1((100 * a.m) / a.n),
        ecart_pts: r1(d),
        ecart_en_premier: a.nf ? r1((100 * (a.kf - a.mf)) / a.nf) : null,
        ecart_en_second: a.ns ? r1((100 * (a.ks - a.ms)) / a.ns) : null,
        verdict: a.n < 24 ? "trop peu de mains" : d > 2 ? "garder" : d < -2 ? "mulligan" : "au choix",
      };
    })
    .sort((a, b) => Number(a.adversaire !== "Tous") - Number(b.adversaire !== "Tous") || a.adversaire.localeCompare(b.adversaire) || ORDRE_TYPES.indexOf(a.type) - ORDRE_TYPES.indexOf(b.type));
}
