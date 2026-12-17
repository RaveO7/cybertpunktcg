// Étude complète d'un deck par simulation : matchups contre les decks méta, classement du méta, effet du
// premier joueur, mains de départ (garder ou mulligan, testé en parties appariées), impact de chaque carte,
// combinaisons jouées dans le même tour, moments clés (Go Solo, appels de Legends), ordre des dés et
// optimisation de la liste par recherche locale. Résultats : resultats.json + rapport.md + parties commentées.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { rapide, type SimContext } from "../agents";
import { countsOf, type MetaDeck } from "../decks";
import type { DeckList } from "../engine";
import { DEFAULT_WEIGHTS, FEATURES, type GreedyOptions } from "../ia";
import { playGame } from "../match";
import { renderReport } from "../rapport";
import type { Pool } from "../pool";
import { parties, tauxMatchs } from "../resultats";
import type { MatchTask } from "../worker";
import { cardStats, combos, keyMoments } from "./cartes";
import { ci, pct, SANS_PLAFOND, score, vsTasks } from "./commun";
import { openingStudy } from "./mains";
import { matchupOf } from "./matchups";
import { optimizeDeck } from "./optimisation";

/** Étude d'une liste par l'IA rapide, en matchs Bo3 (volumes comptés en parties). */
export async function runStudy(pool: Pool, ctx: SimContext, deck: DeckList, metas: MetaDeck[], w: GreedyOptions, out: string, scale = 1, plafond = SANS_PLAFOND) {
  const defs = ctx.defs;
  const n = (x: number) => Math.max(8, Math.round(x * scale));
  const t0 = Date.now();
  const log = (s: string) => console.log(`[${Math.round((Date.now() - t0) / 1000)} s] ${s}`);
  const field: DeckList[] = metas;
  const N = n(600);

  log("1. Matchups du deck contre chaque archétype méta");
  const mainMs = await pool.runMatches(field.flatMap((r) => vsTasks(deck, r, N, w, "main")));
  const matchups = field.map((r) => matchupOf(r.name, mainMs.filter((x) => x.tag === r.name))).sort((a, b) => b.winRate - a.winRate);
  const overall = matchupOf("tout le méta", mainMs);
  const mainRs = parties(mainMs);

  log("2. Classement du méta (tournoi toutes rondes)");
  const all: DeckList[] = [deck, ...field];
  const rrTasks: MatchTask[] = [];
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) rrTasks.push(...vsTasks(all[i], all[j], n(200), w, `rr-${i}`).map((t) => ({ ...t, tag: `${i}-${j}` })));
  const rrMs = await pool.runMatches(rrTasks);
  const table = all.map(() => ({ s: 0, n: 0 }));
  const matrix: number[][] = all.map(() => all.map(() => NaN));
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const wr = tauxMatchs(rrMs.filter((r) => r.tag === `${i}-${j}`));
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
    const tasks = field.flatMap((r) => vsTasks(deck, r, n(200), w, "pol").map((t) => ({ ...t, agents: [rapide({ ...w, ...o }), rapide(w)] as MatchTask["agents"] })));
    const games = parties(await pool.runMatches(tasks));
    const wr = score(games);
    policies.push({ name, winRate: wr, ci: ci(wr, games.length) });
    log(`  ${name} : ${pct(wr)}`);
  }

  log("6. Optimisation de la liste (recherche locale, échanges d'une carte)");
  const opt = await optimizeDeck(pool, defs, deck, field, w, log, n(24), plafond);
  const optFinal = await pool.runMatches(field.flatMap((r) => vsTasks(opt.deck, r, n(300), w, "opt-final")));
  const origFinal = await pool.runMatches(field.flatMap((r) => vsTasks(deck, r, n(300), w, "opt-final")));

  log("7. Parties commentées");
  const examples: { title: string; log: string[] }[] = [];
  // Trois premiers adversaires ; en duel ciblé (--contre), le seul adversaire.
  for (const [i, rival] of field.slice(0, 3).entries()) {
    const rec = playGame(ctx, [deck, rival], 777 + i, [rapide(w), rapide(w)], { log: true });
    examples.push({ title: `${deck.name} contre ${rival.name} (${rec.winner === 0 ? "victoire" : rec.winner === 1 ? "défaite" : "nul"}, ${rec.turns} tours)`, log: rec.log ?? [] });
  }

  const results = {
    date: new Date().toISOString(),
    deck: { name: deck.name, legends: deck.legends.map((c) => defs.get(c)?.name), cards: countsOf(deck) },
    games: mainRs.length + parties(rrMs).length + opening.hands * opening.perHand * 2,
    matchs: mainMs.length + rrMs.length,
    weights: Object.fromEntries(FEATURES.map((f, i) => [f, Number((w.weights ?? DEFAULT_WEIGHTS)[i].toFixed(2))])),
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
      original: tauxMatchs(origFinal),
      optimized: tauxMatchs(optFinal),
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
