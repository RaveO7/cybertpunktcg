// Side deck de 7 cartes : valeur de chaque carte en plus ou en moins contre chaque deck, échanges 1 pour 1
// réellement joués, choix des 7 cartes qui couvrent le mieux le méta (pondéré par sa fréquence) ; ces étapes
// de volume se jouent en Bo3 sans side, par l'IA rapide, notées par partie. La validation (validerSide) joue
// ensuite des matchs Bo3 neufs avec l'IA publiée, sans side puis avec le plan appliqué en parties 2 et 3.
import { rapide, type AgentSpec } from "../agents";
import { countsOf, expand, type MetaDeck } from "../decks";
import type { DeckList } from "../engine";
import type { Plafond } from "../etude/commun";
import { ownedAllowed } from "../recherche/regles";
import type { GreedyOptions } from "../ia";
import { trioKey, type SidePlan } from "../match-bo3";
import type { MatchResult, Pool } from "../pool";
import { miroir } from "../premier-joueur";
import { colonnesBo3, matchsPour, tauxMatchs, tauxParties } from "../resultats";
import type { MatchTask } from "../worker";
import { r1, type Defs } from "./analyses";

const SIDE = 7;
type Counts = Record<string, number>;
type Swap = { i: string; o: string; g: number };
export type Tailles = { tri: number; echanges: number };

function withChanges(deck: DeckList, base: Counts, ins: string[], outs: string[]): DeckList {
  const c = { ...base };
  for (const i of ins) c[i] = (c[i] ?? 0) + 1;
  for (const o of outs) c[o] = (c[o] ?? 0) - 1;
  for (const k of Object.keys(c)) if (c[k] <= 0) delete c[k];
  return { name: "v", legends: deck.legends, cards: expand(c) };
}

/** Mêmes graines pour toutes les variantes contre un adversaire : les écarts mesurent la carte, pas le tirage. */
const tasks = (deck: DeckList, opp: DeckList, matchs: number, seed0: number, spec: AgentSpec, plans?: MatchTask["plans"]): MatchTask[] =>
  Array.from({ length: matchs }, (_, i) => {
    const { k, first } = miroir(i);
    return { decks: [deck, opp], seed: seed0 + k * 7919, agents: [spec, spec], first, plans };
  });

/** Joue les lots par paquets et ne garde que le taux de parties gagnées (les relevés complets saturent la mémoire). */
async function runScored(pool: Pool, groups: { key: string; tasks: MatchTask[] }[]) {
  const out = new Map<string, number>();
  const batch = Math.max(1, Math.floor(5_000 / (groups[0]?.tasks.length ?? 1)));
  for (let g = 0; g < groups.length; g += batch) {
    const part = groups.slice(g, g + batch);
    const ms = await pool.runMatches(part.flatMap((x) => x.tasks));
    let i = 0;
    for (const x of part) {
      out.set(x.key, 100 * tauxParties(ms.slice(i, i + x.tasks.length)));
      i += x.tasks.length;
    }
  }
  return out;
}

export async function sideDeck(pool: Pool, defs: Defs, deck: DeckList, metas: MetaDeck[], w: GreedyOptions, n: Tailles, log: (s: string) => void, plafond: Plafond) {
  const name = (c: string) => defs.get(c)?.name ?? c;
  const spec = rapide(w);
  const gc = countsOf(deck);
  const cands = ownedAllowed(defs, deck.legends, plafond).filter((c) => (gc[c] ?? 0) < plafond(c));
  const outsAll = Object.keys(gc);
  const totalApp = metas.reduce((s, m) => s + m.appearances, 0);
  const weight = new Map(metas.map((m) => [m.archetype, m.appearances / totalApp]));

  // 1. Tri : une copie en plus et une copie en moins, adversaire par adversaire.
  log(`side 1/3 : tri de ${cands.length} entrées et ${outsAll.length} sorties`);
  const variants = [{ key: "base", deck }, ...cands.map((c) => ({ key: `+${c}`, deck: withChanges(deck, gc, [c], []) })), ...outsAll.map((c) => ({ key: `-${c}`, deck: withChanges(deck, gc, [], [c]) }))];
  const g1: { key: string; tasks: MatchTask[] }[] = [];
  metas.forEach((m, mi) => variants.forEach((v) => g1.push({ key: `${v.key}|${m.archetype}`, tasks: tasks(v.deck, m, matchsPour(n.tri), 11_000_000 + mi * 1_000_003, spec) })));
  const s1 = await runScored(pool, g1);
  const add = new Map<string, number>();
  const rem = new Map<string, number>();
  for (const m of metas) {
    const b = s1.get(`base|${m.archetype}`) as number;
    for (const c of cands) add.set(`${c}|${m.archetype}`, (s1.get(`+${c}|${m.archetype}`) as number) - b);
    for (const c of outsAll) rem.set(`${c}|${m.archetype}`, (s1.get(`-${c}|${m.archetype}`) as number) - b);
  }

  // 2. Échanges réels : meilleures entrées (de l'adversaire et du méta) contre les meilleures sorties.
  const globalAdd = (c: string) => metas.reduce((s, m) => s + (weight.get(m.archetype) as number) * (add.get(`${c}|${m.archetype}`) as number), 0);
  const globalIns = cands.slice().sort((a, b) => globalAdd(b) - globalAdd(a)).slice(0, 6);
  log(`side 2/3 : échanges réels ; entrées méta : ${globalIns.map(name).join(", ")}`);
  const swaps = new Map<string, { ins: string[]; outs: string[] }>();
  const g2: { key: string; tasks: MatchTask[] }[] = [];
  metas.forEach((m, mi) => {
    const a = m.archetype;
    const ins = [...new Set([...cands.slice().sort((x, y) => (add.get(`${y}|${a}`) as number) - (add.get(`${x}|${a}`) as number)).slice(0, 7), ...globalIns])];
    const outs = outsAll.slice().sort((x, y) => (rem.get(`${y}|${a}`) as number) - (rem.get(`${x}|${a}`) as number)).slice(0, 5);
    swaps.set(a, { ins, outs });
    const seed = 22_000_000 + mi * 1_000_003;
    g2.push({ key: `base|${a}`, tasks: tasks(deck, m, matchsPour(n.echanges), seed, spec) });
    for (const i of ins) for (const o of outs) g2.push({ key: `${i}>${o}|${a}`, tasks: tasks(withChanges(deck, gc, [i], [o]), m, matchsPour(n.echanges), seed, spec) });
  });
  const s2 = await runScored(pool, g2);
  const swapGain = new Map<string, Swap[]>();
  for (const m of metas) {
    const b = s2.get(`base|${m.archetype}`) as number;
    const { ins, outs } = swaps.get(m.archetype) as { ins: string[]; outs: string[] };
    swapGain.set(m.archetype, ins.flatMap((i) => outs.map((o) => ({ i, o, g: (s2.get(`${i}>${o}|${m.archetype}`) as number) - b }))).sort((x, y) => y.g - x.g));
  }

  // 3. Choix des 7 cartes : meilleur plan par adversaire (sorties distinctes, rendement décroissant), pondéré par le méta.
  const planFor = (side: Counts, opp: string) => {
    const left = { ...side };
    const outLeft = { ...gc };
    const plan: Swap[] = [];
    for (const s of swapGain.get(opp) as Swap[]) {
      if (s.g <= 1.5 || plan.length >= SIDE) break;
      if ((left[s.i] ?? 0) <= 0 || (outLeft[s.o] ?? 0) <= 0) continue;
      left[s.i]--;
      outLeft[s.o]--;
      plan.push(s);
    }
    return plan;
  };
  const valueOf = (side: Counts) => metas.reduce((s, m) => s + (weight.get(m.archetype) as number) * planFor(side, m.archetype).reduce((a, p, k) => a + p.g * Math.pow(0.6, k), 0), 0);
  const side: Counts = {};
  const pickable = [...new Set([...swapGain.values()].flat().map((s) => s.i))];
  for (let k = 0; k < SIDE; k++) {
    let best: { c: string; v: number } | null = null;
    for (const c of pickable) {
      if ((side[c] ?? 0) + (gc[c] ?? 0) >= plafond(c)) continue;
      const v = valueOf({ ...side, [c]: (side[c] ?? 0) + 1 });
      if (!best || v > best.v) best = { c, v };
    }
    if (!best) break;
    side[best.c] = (side[best.c] ?? 0) + 1;
  }
  // Recherche locale : remplacer une carte du side tant que la valeur monte.
  for (let pass = 0; pass < 4; pass++) {
    let improved = false;
    for (const out of Object.keys(side))
      for (const c of pickable) {
        if (c === out || !side[out] || (side[c] ?? 0) + (gc[c] ?? 0) >= plafond(c)) continue;
        const trial: Counts = { ...side, [out]: side[out] - 1, [c]: (side[c] ?? 0) + 1 };
        if (trial[out] === 0) delete trial[out];
        if (valueOf(trial) > valueOf(side) + 1e-9) {
          for (const k of Object.keys(side)) delete side[k];
          Object.assign(side, trial);
          improved = true;
        }
      }
    if (!improved) break;
  }
  log(`side 3/3 : ${Object.entries(side).map(([c, k]) => `${k}× ${name(c)}`).join(", ")}`);

  const plans = metas.map((m) => ({ adversaire: m.archetype, legends: m.legends, poids: weight.get(m.archetype) as number, echanges: planFor(side, m.archetype) }));
  return {
    side: Object.entries(side).map(([code, exemplaires]) => ({ code, carte: name(code), exemplaires, type: defs.get(code)?.type ?? "", cout: defs.get(code)?.cost ?? null, couleur: defs.get(code)?.color ?? "" })),
    plans,
    tri_entrees: cands
      .map((c) => ({ carte: name(c), code: c, meta: r1(globalAdd(c)), par_adv: Object.fromEntries(metas.map((m) => [m.archetype, r1(add.get(`${c}|${m.archetype}`) as number)])) }))
      .sort((a, b) => b.meta - a.meta),
  };
}

export type SideResult = Awaited<ReturnType<typeof sideDeck>>;

/** Plan de side jouable en Bo3 : échanges par trio de Legends adverse. */
export function toSidePlan(plans: SideResult["plans"]): SidePlan {
  const out: SidePlan = {};
  for (const p of plans) if (p.echanges.length > 0) out[trioKey(p.legends)] = { entrees: p.echanges.map((x) => x.i), sorties: p.echanges.map((x) => x.o) };
  return out;
}

/**
 * Validation sur des matchs Bo3 neufs, par l'IA publiée : sans side, puis avec le plan appliqué en parties 2 et 3
 * (mêmes graines). Rend aussi les matchs avec side de chaque adversaire, base de l'étude de jeu publiée.
 */
export async function validerSide(pool: Pool, defs: Defs, deck: DeckList, metas: MetaDeck[], side: SideResult, publiee: AgentSpec, matchs: number) {
  const name = (c: string) => defs.get(c)?.name ?? c;
  const plan = toSidePlan(side.plans);
  const avec: MatchResult[][] = [];
  const resultat = [];
  for (const [mi, m] of metas.entries()) {
    const seed = 33_000_000 + mi * 1_000_003;
    const sans = await pool.runMatches(tasks(deck, m, matchs, seed, publiee));
    const ms = await pool.runMatches(tasks(deck, m, matchs, seed, publiee, [plan, null]));
    avec.push(ms);
    const p = side.plans[mi];
    resultat.push({
      adversaire: m.archetype,
      poids_meta: r1(100 * p.poids),
      sans_side: r1(100 * tauxMatchs(sans)),
      avec_side: r1(100 * tauxMatchs(ms)),
      gain: r1(100 * (tauxMatchs(ms) - tauxMatchs(sans))),
      ...colonnesBo3(ms),
      plan: p.echanges.map((x) => ({ entre: name(x.i), sort: name(x.o), gain_seul: r1(x.g) })),
    });
  }
  return { resultat, avec };
}

/** Side calculé puis validé en Bo3 par l'IA publiée (guide et recherche du meilleur deck). */
export type SideValide = SideResult & { resultat: Awaited<ReturnType<typeof validerSide>>["resultat"] };
