// Optimisation de la liste par recherche locale : échanges d'une carte, revalidés sur des graines neuves.
import { countsOf, expand } from "../decks";
import { mulberry32, type DeckList } from "../engine";
import type { GreedyOptions } from "../ia";
import type { Pool } from "../pool";
import { tauxParties } from "../resultats";
import { ownedAllowed } from "../recherche/regles";
import { pct, vsTasks, type Defs, type Plafond } from "./commun";

async function fieldWR(pool: Pool, deck: DeckList, field: DeckList[], w: GreedyOptions, perRival: number, label: string) {
  const tasks = field.flatMap((r) => vsTasks(deck, r, perRival, w, label));
  return tauxParties(await pool.runMatches(tasks));
}

export async function optimizeDeck(pool: Pool, defs: Defs, deck: DeckList, field: DeckList[], w: GreedyOptions, log: (s: string) => void, per: number, plafond: Plafond) {
  const candidates = ownedAllowed(defs, deck.legends, plafond);
  const rng = mulberry32(99);
  let current = deck;
  let currentWR = await fieldWR(pool, current, field, w, per * 2, "opt-base");
  const steps: { out: string; in: string; outCode: string; inCode: string; before: number; after: number }[] = [];
  for (let step = 0; step < 6; step++) {
    const counts = countsOf(current);
    const swaps: { out: string; in: string }[] = [];
    const outs = Object.keys(counts);
    for (let k = 0; k < 28; k++) {
      const out = outs[Math.floor(rng() * outs.length)];
      const pool2 = candidates.filter((c) => c !== out && (counts[c] ?? 0) < plafond(c));
      const inn = pool2[Math.floor(rng() * pool2.length)];
      if (!swaps.some((s) => s.out === out && s.in === inn)) swaps.push({ out, in: inn });
    }
    let best: { out: string; in: string; wr: number } | null = null;
    for (const s of swaps) {
      const c = { ...counts };
      c[s.out]--;
      c[s.in] = (c[s.in] ?? 0) + 1;
      const variant = { ...current, cards: expand(c) };
      const wr = await fieldWR(pool, variant, field, w, per, `opt-${step}`);
      if (!best || wr > best.wr) best = { ...s, wr };
    }
    if (!best) break;
    // Revalidation sur des graines neuves (le meilleur de 28 est optimiste).
    const c = { ...counts };
    c[best.out]--;
    c[best.in] = (c[best.in] ?? 0) + 1;
    const variant = { ...current, cards: expand(c) };
    const check = await fieldWR(pool, variant, field, w, per * 2, `opt-check-${step}`);
    const base = await fieldWR(pool, current, field, w, per * 2, `opt-check-${step}`);
    log(`  étape ${step + 1} : -${defs.get(best.out)?.name} +${defs.get(best.in)?.name} → ${pct(check)} contre ${pct(base)}`);
    if (check > base + 0.01) {
      steps.push({ out: defs.get(best.out)?.name ?? best.out, in: defs.get(best.in)?.name ?? best.in, outCode: best.out, inCode: best.in, before: base, after: check });
      current = variant;
      currentWR = check;
    }
  }
  return { deck: current, steps, finalWR: currentWR };
}
