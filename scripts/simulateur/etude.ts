// Étude complète d'un deck par simulation : matchups contre les decks méta, classement du méta, effet du
// premier joueur, mains de départ (garder ou mulligan, testé en parties appariées), impact de chaque carte,
// combinaisons jouées dans le même tour, moments clés (Go Solo, appels de Legends), ordre des dés et
// optimisation de la liste par recherche locale. Résultats : resultats.json + rapport.md + parties commentées.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { UNSUPPORTED } from "./cards";
import { countsOf, expand, type MetaDeck } from "./decks";
import { mulberry32, shuffle, type DeckList } from "./engine";
import { FEATURES, handCategory, handFeatures, type GreedyOptions, type Weights } from "./ia";
import { playGame } from "./match";
import { renderReport } from "./rapport";
import type { Pool, Result } from "./pool";
import type { CardDef, GameState, PlayerId } from "./types";
import type { Task } from "./worker";

type Defs = Map<string, CardDef>;

const pct = (x: number) => `${(x * 100).toFixed(1)} %`;
/** Demi-largeur de l'intervalle de confiance à 95 % d'une proportion. */
const ci = (p: number, n: number) => (n > 0 ? 1.96 * Math.sqrt((p * (1 - p)) / n) : 0);

function score(results: Result[], seat: PlayerId = 0) {
  let s = 0;
  for (const r of results) s += r.winner === seat ? 1 : r.winner === -1 ? 0.5 : 0;
  return results.length ? s / results.length : 0;
}

function seedBase(label: string) {
  let h = 2166136261;
  for (const ch of label) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) % 1e8;
}

function vsTasks(deck: DeckList, rival: DeckList, n: number, w: Weights, label: string, extra: Partial<Task> = {}): Task[] {
  const base = seedBase(label + rival.name);
  return Array.from({ length: n }, (_, i) => ({ decks: [deck, rival], seed: base + i, agents: [{ weights: w }, { weights: w }], tag: rival.name, ...extra }));
}

// ---------- 1. Matchups ----------

export type Matchup = { rival: string; n: number; winRate: number; ci: number; onPlay: number; onDraw: number; avgTurns: number };

function matchupOf(rival: string, rs: Result[]): Matchup {
  const play = rs.filter((r) => r.first === 0);
  const drawn = rs.filter((r) => r.first === 1);
  const wr = score(rs);
  return {
    rival,
    n: rs.length,
    winRate: wr,
    ci: ci(wr, rs.length),
    onPlay: score(play),
    onDraw: score(drawn),
    avgTurns: rs.reduce((s, r) => s + r.turns, 0) / Math.max(1, rs.length),
  };
}

// ---------- 2. Statistiques de cartes ----------

type CardStat = {
  code: string;
  name: string;
  copies: number;
  seenGames: number;
  seenWR: number;
  notSeenWR: number;
  impact: number;
  openingWR: number;
  openingGames: number;
  playedGames: number;
  playedWR: number;
  avgTurnPlayed: number;
  soldRate: number;
};

function cardStats(defs: Defs, deck: DeckList, rs: Result[]): CardStat[] {
  const counts = countsOf(deck);
  const out: CardStat[] = [];
  for (const [code, copies] of Object.entries(counts)) {
    let seenN = 0, seenW = 0, notN = 0, notW = 0, openN = 0, openW = 0, playN = 0, playW = 0, turnSum = 0, turnN = 0, sold = 0;
    for (const r of rs) {
      const win = r.winner === 0 ? 1 : r.winner === -1 ? 0.5 : 0;
      const seen = r.opening[0].includes(code) || r.events.some((e) => e.t === "draw" && e.p === 0 && e.code === code);
      if (seen) {
        seenN++;
        seenW += win;
      } else {
        notN++;
        notW += win;
      }
      if (r.opening[0].includes(code)) {
        openN++;
        openW += win;
      }
      const plays = r.events.filter((e) => e.t === "play" && e.p === 0 && e.code === code);
      if (plays.length) {
        playN++;
        playW += win;
        turnSum += plays[0].turn;
        turnN++;
      }
      sold += r.events.filter((e) => e.t === "sell" && e.p === 0 && e.code === code).length;
    }
    const seenWR = seenN ? seenW / seenN : 0;
    const notSeenWR = notN ? notW / notN : 0;
    out.push({
      code,
      name: defs.get(code)?.name ?? code,
      copies,
      seenGames: seenN,
      seenWR,
      notSeenWR,
      impact: seenWR - notSeenWR,
      openingWR: openN ? openW / openN : 0,
      openingGames: openN,
      playedGames: playN,
      playedWR: playN ? playW / playN : 0,
      avgTurnPlayed: turnN ? turnSum / turnN : 0,
      soldRate: seenN ? sold / seenN : 0,
    });
  }
  return out.sort((a, b) => b.impact - a.impact);
}

// ---------- 3. Combinaisons jouées dans le même tour ----------

type Combo = { a: string; b: string; n: number; winRate: number; baseline: number; uplift: number };

function combos(defs: Defs, rs: Result[], minCount: number): Combo[] {
  const pairGames = new Map<string, { n: number; w: number }>();
  const cardGames = new Map<string, { n: number; w: number }>();
  for (const r of rs) {
    const win = r.winner === 0 ? 1 : r.winner === -1 ? 0.5 : 0;
    const byTurn = new Map<number, Set<string>>();
    const played = new Set<string>();
    for (const e of r.events) {
      if (e.p !== 0 || (e.t !== "play" && e.t !== "solo" && e.t !== "call" && e.t !== "ability")) continue;
      const key = e.t === "play" ? e.code : `${e.t}:${e.code}`;
      played.add(key);
      if (!byTurn.has(e.turn)) byTurn.set(e.turn, new Set());
      byTurn.get(e.turn)?.add(key);
    }
    for (const c of played) {
      const s = cardGames.get(c) ?? { n: 0, w: 0 };
      s.n++;
      s.w += win;
      cardGames.set(c, s);
    }
    const pairs = new Set<string>();
    for (const set of byTurn.values()) {
      const arr = [...set].sort();
      for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) pairs.add(`${arr[i]}|${arr[j]}`);
    }
    for (const p of pairs) {
      const s = pairGames.get(p) ?? { n: 0, w: 0 };
      s.n++;
      s.w += win;
      pairGames.set(p, s);
    }
  }
  const label = (k: string) => {
    const [kind, code] = k.includes(":") ? k.split(":") : ["", k];
    const name = defs.get(code)?.name ?? code;
    return kind === "solo" ? `${name} (Go Solo)` : kind === "call" ? `Appel ${name}` : kind === "ability" ? `${name} (capacité)` : name;
  };
  const out: Combo[] = [];
  for (const [k, s] of pairGames) {
    if (s.n < minCount) continue;
    const [a, b] = k.split("|");
    const ga = cardGames.get(a);
    const gb = cardGames.get(b);
    const baseline = ((ga ? ga.w / ga.n : 0) + (gb ? gb.w / gb.n : 0)) / 2;
    out.push({ a: label(a), b: label(b), n: s.n, winRate: s.w / s.n, baseline, uplift: s.w / s.n - baseline });
  }
  return out.sort((x, y) => y.uplift - x.uplift);
}

// ---------- 4. Moments clés ----------

function keyMoments(defs: Defs, rs: Result[]) {
  const legends = new Map<string, { firstCall: number[]; callWins: number; called: number; solo: number[]; soloWins: number; soloN: number }>();
  const firstCallBy = new Map<string, { n: number; w: number }>();
  const killTargets = new Map<string, number>();
  for (const r of rs) {
    const win = r.winner === 0 ? 1 : r.winner === -1 ? 0.5 : 0;
    let firstCall = true;
    for (const e of r.events) {
      if (e.p !== 0) continue;
      if (e.t === "call") {
        const s = legends.get(e.code) ?? { firstCall: [], callWins: 0, called: 0, solo: [], soloWins: 0, soloN: 0 };
        s.called++;
        s.callWins += win;
        s.firstCall.push(e.turn);
        legends.set(e.code, s);
        if (firstCall) {
          const f = firstCallBy.get(e.code) ?? { n: 0, w: 0 };
          f.n++;
          f.w += win;
          firstCallBy.set(e.code, f);
          firstCall = false;
        }
      }
      if (e.t === "solo") {
        const s = legends.get(e.code) ?? { firstCall: [], callWins: 0, called: 0, solo: [], soloWins: 0, soloN: 0 };
        s.solo.push(e.turn);
        s.soloN++;
        s.soloWins += win;
        legends.set(e.code, s);
      }
      if (e.t === "kill" && e.other) killTargets.set(e.other, (killTargets.get(e.other) ?? 0) + 1);
    }
  }
  // Tour (du joueur) où le Go Solo est joué : tours globaux convertis en « n-ième tour du joueur ».
  const soloTiming: Record<string, { turn: number; n: number; winRate: number }[]> = {};
  for (const r of rs) {
    const win = r.winner === 0 ? 1 : r.winner === -1 ? 0.5 : 0;
    for (const e of r.events) {
      if (e.p !== 0 || e.t !== "solo") continue;
      const own = r.first === 0 ? Math.ceil(e.turn / 2) : Math.floor(e.turn / 2);
      const name = defs.get(e.code)?.name ?? e.code;
      soloTiming[name] ??= [];
      const row = soloTiming[name].find((x) => x.turn === own);
      if (row) {
        row.winRate = (row.winRate * row.n + win) / (row.n + 1);
        row.n++;
      } else soloTiming[name].push({ turn: own, n: 1, winRate: win });
    }
  }
  for (const k of Object.keys(soloTiming)) soloTiming[k].sort((a, b) => a.turn - b.turn);
  const neverSolo: Record<string, { n: number; winRate: number }> = {};
  for (const [code, s] of legends) {
    const name = defs.get(code)?.name ?? code;
    if (!defs.get(code)?.goSolo) continue;
    const without = rs.filter((r) => !r.events.some((e) => e.p === 0 && e.t === "solo" && e.code === code));
    neverSolo[name] = { n: without.length, winRate: score(without) };
    void s;
  }
  return {
    legends: [...legends].map(([code, s]) => ({
      name: defs.get(code)?.name ?? code,
      calledGames: s.called,
      callWR: s.called ? s.callWins / s.called : 0,
      soloGames: s.soloN,
      soloWR: s.soloN ? s.soloWins / s.soloN : 0,
      avgSoloTurn: s.solo.length ? s.solo.reduce((a, b) => a + b, 0) / s.solo.length : 0,
    })),
    firstCall: [...firstCallBy].map(([code, f]) => ({ name: defs.get(code)?.name ?? code, n: f.n, winRate: f.w / f.n })),
    soloTiming,
    neverSolo,
    killTargets: [...killTargets].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([code, n]) => ({ name: defs.get(code)?.name ?? code, n })),
  };
}

// ---------- 5. Mains de départ ----------

/** Parties appariées : la même main initiale (même graine) jouée en gardant puis en faisant mulligan. */
async function openingStudy(pool: Pool, defs: Defs, deck: DeckList, field: DeckList[], w: Weights, hands: number, perHand: number) {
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
        tasks.push({ decks: [deck, rival], seed, agents: [{ weights: w }, { weights: w }], forceHand: hand, forceMulligan: mull, tag: `${h}:${mull ? "m" : "k"}` });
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

/** Copie minimale de partie pour réutiliser handFeatures (qui lit les définitions de cartes). */
function fake(defs: Defs) {
  return { defs } as unknown as GameState;
}

// ---------- 6. Optimisation de la liste ----------

/** Exemplaires d'une carte utilisables au plus (liste + side) : 3, ou ceux de la collection du joueur. */
export type Plafond = (code: string) => number;
export const SANS_PLAFOND: Plafond = () => 3;

export function legalCandidates(defs: Defs, deck: DeckList, plafond: Plafond = SANS_PLAFOND): string[] {
  const ram = new Map<string, number>();
  for (const l of deck.legends) {
    const d = defs.get(l) as CardDef;
    ram.set(d.color, (ram.get(d.color) ?? 0) + d.ram);
  }
  return [...defs.values()]
    .filter((d) => d.type !== "Legend" && d.code.startsWith("cb-") && !UNSUPPORTED.has(d.code) && d.ram <= (ram.get(d.color) ?? 0) && plafond(d.code) > 0)
    .map((d) => d.code);
}

async function fieldWR(pool: Pool, deck: DeckList, field: DeckList[], w: Weights, perRival: number, label: string) {
  const tasks = field.flatMap((r) => vsTasks(deck, r, perRival, w, label));
  return score(await pool.run(tasks));
}

async function optimizeDeck(pool: Pool, defs: Defs, deck: DeckList, field: DeckList[], w: Weights, log: (s: string) => void, per: number, plafond: Plafond) {
  const candidates = legalCandidates(defs, deck, plafond);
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

// ---------- Étude complète ----------

export async function runStudy(pool: Pool, defs: Defs, deck: DeckList, metas: MetaDeck[], w: Weights, out: string, scale = 1, plafond = SANS_PLAFOND) {
  const n = (x: number) => Math.max(8, Math.round(x * scale));
  const t0 = Date.now();
  const log = (s: string) => console.log(`[${Math.round((Date.now() - t0) / 1000)} s] ${s}`);
  const field: DeckList[] = metas;
  const N = n(600);

  log("1. Matchups du deck contre chaque archétype méta");
  const mainRs = await pool.run(field.flatMap((r) => vsTasks(deck, r, N, w, "main")));
  const matchups = field.map((r) => matchupOf(r.name, mainRs.filter((x) => x.tag === r.name))).sort((a, b) => b.winRate - a.winRate);
  const overall = matchupOf("tout le méta", mainRs);

  log("2. Classement du méta (tournoi toutes rondes)");
  const all: DeckList[] = [deck, ...field];
  const rrTasks: Task[] = [];
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) rrTasks.push(...vsTasks(all[i], all[j], n(200), w, `rr-${i}`).map((t) => ({ ...t, tag: `${i}-${j}` })));
  const rrRs = await pool.run(rrTasks);
  const table = all.map(() => ({ s: 0, n: 0 }));
  const matrix: number[][] = all.map(() => all.map(() => NaN));
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const rs = rrRs.filter((r) => r.tag === `${i}-${j}`);
      const wr = score(rs);
      matrix[i][j] = wr;
      matrix[j][i] = 1 - wr;
      table[i].s += wr;
      table[i].n++;
      table[j].s += 1 - wr;
      table[j].n++;
    }
  const ranking = all.map((d, i) => ({ deck: d.name, fieldWR: table[i].s / table[i].n })).sort((a, b) => b.fieldWR - a.fieldWR);

  log("3. Cartes, combinaisons et moments clés");
  const cards = cardStats(defs, deck, mainRs);
  const combo = combos(defs, mainRs, 150);
  const moments = keyMoments(defs, mainRs);
  const turnsToWin = mainRs.filter((r) => r.winner === 0).map((r) => (r.first === 0 ? Math.ceil(r.turns / 2) : Math.floor(r.turns / 2)));

  log("4. Mains de départ (parties appariées garder / mulligan)");
  const opening = await openingStudy(pool, defs, deck, field, w, n(300), 12);

  log("5. Politiques : ordre des dés et règle de mulligan apprise");
  const badCategories = opening.categories.filter((c) => c.delta < 0).map((c) => c.category);
  const policies: { name: string; winRate: number; ci: number }[] = [];
  const variants: [string, GreedyOptions][] = [
    ["dés : évaluation (défaut)", {}],
    ["dés : le plus gros d'abord", { gig: "big-first" }],
    ["dés : le plus petit d'abord", { gig: "small-first" }],
    [`mulligan : règle apprise (renvoyer ${badCategories.join(", ") || "rien"})`, { mulliganRule: badCategories }],
    ["mulligan : jamais", { mulliganRule: "never" }],
  ];
  for (const [name, o] of variants) {
    const tasks = field.flatMap((r) => vsTasks(deck, r, n(200), w, "pol").map((t) => ({ ...t, agents: [{ weights: w, ...o }, { weights: w }] as Task["agents"] })));
    const wr = score(await pool.run(tasks));
    policies.push({ name, winRate: wr, ci: ci(wr, tasks.length) });
    log(`  ${name} : ${pct(wr)}`);
  }

  log("6. Optimisation de la liste (recherche locale, échanges d'une carte)");
  const opt = await optimizeDeck(pool, defs, deck, field, w, log, n(24), plafond);
  const optFinal = await pool.run(field.flatMap((r) => vsTasks(opt.deck, r, n(300), w, "opt-final")));
  const origFinal = await pool.run(field.flatMap((r) => vsTasks(deck, r, n(300), w, "opt-final")));

  log("7. Parties commentées");
  const examples: { title: string; log: string[] }[] = [];
  for (const [i, rival] of [field[0], field[1], field[2]].entries()) {
    const rec = playGame(defs, [deck, rival], 777 + i, [{ weights: w }, { weights: w }], { log: true });
    examples.push({ title: `${deck.name} contre ${rival.name} (${rec.winner === 0 ? "victoire" : rec.winner === 1 ? "défaite" : "nul"}, ${rec.turns} tours)`, log: rec.log ?? [] });
  }

  const results = {
    date: new Date().toISOString(),
    deck: { name: deck.name, legends: deck.legends.map((c) => defs.get(c)?.name), cards: countsOf(deck) },
    games: mainRs.length + rrRs.length + opening.hands * opening.perHand * 2,
    weights: Object.fromEntries(FEATURES.map((f, i) => [f, Number(w[i].toFixed(2))])),
    overall,
    matchups,
    ranking,
    matrix: { decks: all.map((d) => d.name), values: matrix },
    cards,
    combos: combo.slice(0, 25),
    antiCombos: combo.slice(-10).reverse(),
    moments,
    turnsToWin: histogram(turnsToWin),
    opening: { ...opening, rows: undefined },
    policies,
    optimization: {
      steps: opt.steps,
      original: score(origFinal),
      optimized: score(optFinal),
      n: optFinal.length,
      list: Object.fromEntries(Object.entries(countsOf(opt.deck)).map(([c, n]) => [defs.get(c)?.name ?? c, n])),
    },
    examples,
  };
  writeFileSync(path.join(out, "resultats.json"), JSON.stringify(results, null, 1));
  writeFileSync(path.join(out, "tableaux.md"), renderReport(results));
  for (const [i, ex] of examples.entries()) writeFileSync(path.join(out, `partie-${i + 1}.txt`), [ex.title, "", ...ex.log, ""].join("\n"));
  log(`Terminé : ${results.games} parties principales, résultats dans ${out}`);
  return results;
}

function histogram(xs: number[]) {
  const h: Record<number, number> = {};
  for (const x of xs) h[x] = (h[x] ?? 0) + 1;
  return h;
}
