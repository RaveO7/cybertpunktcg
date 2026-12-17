// IA du simulateur : évaluation linéaire d'une position (poids apprenables par auto-apprentissage) et
// choix glouton par anticipation : chaque action possible est jouée sur une copie de la partie où les
// informations cachées sont remplacées par un échantillon compatible avec ce que sait le joueur
// (information.ts), puis la position obtenue est évaluée. Les réactions adverses sont anticipées (un niveau).
import {
  applyAction,
  applyReaction,
  cloneGame,
  cred,
  def,
  faceUpLegends,
  finishTurn,
  gigs8,
  isBlocker,
  minGigs,
  opp,
  resolveAttackNow,
  unitPower,
  valuePairs,
} from "./engine";
import { echantillonner, INCONNUE, type InfoContext } from "./information";
import type { Action, Agent, GameState, PlayerId, Reaction, UnitInst } from "./types";

export const FEATURES = [
  "écart de Gigs",
  "proche de 7 (moi)",
  "proche de 7 (adversaire)",
  "écart de Street Cred",
  "puissance de mes Units",
  "puissance adverse",
  "nombre de mes Units",
  "nombre d'Units adverses",
  "mes Units épuisées (exposées)",
  "Units adverses épuisées",
  "mes bloqueurs prêts",
  "bloqueurs adverses prêts",
  "ma main",
  "main adverse",
  "mes Eddies",
  "Eddies adverses",
  "mes Legends face visible",
  "mes Legends restantes",
  "ma menace de vol",
  "menace de vol adverse",
  "mes Gear",
  "deck presque vide",
  "Gigs 8+",
  "paires de valeurs",
  "Gigs min",
] as const;

export type Weights = number[];

export const DEFAULT_WEIGHTS: Weights = [
  10, 3, -3, 0.5, 2, -2, 1, -1, -1, 0.5, 1.5, -1, 1, -0.5, 1.5, -0.5, 0.5, 1, 3, -3, 0.5, -2, 0.3, 0.3, 0.1,
];

/** Puissance durable (sans les bonus et malus « ce tour ») : ce qui compte au-delà du tour en cours. */
function lastingPower(g: GameState, p: PlayerId, u: UnitInst, attacking = false) {
  return Math.max(0, unitPower(g, p, u, { attacking }) - u.tmpPower);
}

function threat(g: GameState, p: PlayerId) {
  // Vols potentiels au prochain tour de p : Units capables d'attaquer la zone de Gigs, moins les bloqueurs adverses.
  const ps = g.players[p];
  let steals = 0;
  for (const u of ps.field) {
    if (u.noAttack) continue;
    const pw = lastingPower(g, p, u, true);
    if (pw > 0) steals += Math.floor(pw / 10) + 1;
  }
  const blockers = g.players[opp(p)].field.filter((u) => isBlocker(g, u)).length;
  return Math.max(0, steals - blockers);
}

export function features(g: GameState, p: PlayerId): number[] {
  const me = g.players[p];
  const them = g.players[opp(p)];
  const power = (o: PlayerId, filter: (spent: boolean) => boolean) =>
    g.players[o].field.reduce((s, u) => (filter(u.spent) ? s + lastingPower(g, o, u) : s), 0) / 10;
  const readyBlockers = (o: PlayerId) => g.players[o].field.filter((u) => !u.spent && isBlocker(g, u)).length;
  const gear = me.field.reduce((s, u) => s + u.gear.length, 0) + me.legends.reduce((s, l) => s + l.gear.length, 0);
  return [
    me.gigs.length - them.gigs.length,
    Math.max(0, me.gigs.length - 4) ** 2,
    Math.max(0, them.gigs.length - 4) ** 2,
    (cred(me) - cred(them)) / 10,
    power(p, () => true),
    power(opp(p), () => true),
    me.field.length,
    them.field.length,
    power(p, (s) => s),
    power(opp(p), (s) => s),
    readyBlockers(p),
    readyBlockers(opp(p)),
    me.hand.length,
    them.hand.length,
    me.eddies,
    them.eddies,
    faceUpLegends(me),
    me.legends.filter((l) => l.zone !== "removed").length,
    threat(g, p),
    threat(g, opp(p)),
    gear,
    Math.max(0, 5 - me.deck.length),
    gigs8(me),
    valuePairs(me),
    minGigs(me),
  ];
}

export function evaluate(g: GameState, p: PlayerId, w: Weights): number {
  if (g.winner === p) return 1e4;
  if (g.winner === opp(p)) return -1e4;
  if (g.draw) return 0;
  const f = features(g, p);
  let s = 0;
  for (let i = 0; i < f.length; i++) s += w[i] * f[i];
  return s;
}

/** Position en fin de tour de p : l'adversaire gagnera au début de son tour s'il a 7 Gigs. */
export function evaluateEndOfTurn(g: GameState, p: PlayerId, w: Weights) {
  if (g.winner === null && g.players[opp(p)].gigs.length >= 7) return -1e4;
  return evaluate(g, p, w);
}

export type MulliganPolicy = (g: GameState, p: PlayerId) => boolean;
export type GigPolicy = "eval" | "big-first" | "small-first";

/** Main de départ « jouable » : au moins une Unit de coût ≤ 5 et deux cartes vendables. */
export const defaultMulligan: MulliganPolicy = (g, p) => {
  const hand = g.players[p].hand;
  const cheapUnits = hand.filter((c) => def(g, c).type === "Unit" && (def(g, c).cost ?? 9) <= 5).length;
  const sellable = hand.filter((c) => def(g, c).sell).length;
  return cheapUnits === 0 || sellable < 2;
};

export type HandFeatures = { units: number; cheapUnits: number; sellable: number; programs: number; gear: number; avgCost: number };

export function handFeatures(g: GameState, hand: string[]): HandFeatures {
  const d = hand.map((c) => def(g, c));
  const units = d.filter((x) => x.type === "Unit");
  return {
    units: units.length,
    cheapUnits: units.filter((x) => (x.cost ?? 9) <= 4).length,
    sellable: d.filter((x) => x.sell).length,
    programs: d.filter((x) => x.type === "Program").length,
    gear: d.filter((x) => x.type === "Gear").length,
    avgCost: d.reduce((s, x) => s + (x.cost ?? 0), 0) / d.length,
  };
}

export const HAND_CATEGORIES = ["0 Unit", "Units chères seulement (5+)", "1 seule Unit (≤4)", "2-3 Units dont 1+ à ≤4", "4+ Units"] as const;

/** Catégorie d'une main de départ (étude des mulligans, règle de mulligan apprise). */
export function handCategory(f: HandFeatures) {
  if (f.units === 0) return HAND_CATEGORIES[0];
  if (f.cheapUnits === 0) return HAND_CATEGORIES[1];
  if (f.units === 1) return HAND_CATEGORIES[2];
  if (f.units <= 3) return HAND_CATEGORIES[3];
  return HAND_CATEGORIES[4];
}

function ruleMulligan(bad: string[]): MulliganPolicy {
  return (g, p) => bad.includes(handCategory(handFeatures(g, g.players[p].hand)));
}

export type GreedyOptions = {
  weights?: Weights;
  /** Poids des réactions (blocages compris) ; à défaut, ceux des actions. */
  reactionWeights?: Weights;
  mulligan?: MulliganPolicy;
  /** Catégories de mains à renvoyer (règle apprise), ou « never ». Transmissible aux fils de calcul. */
  mulliganRule?: string[] | "never";
  gig?: GigPolicy;
  /** Probabilité de jouer une action au hasard (exploration pendant l'apprentissage). */
  epsilon?: number;
  name?: string;
};

/** Agent utilisé dans les copies d'anticipation : réactions évaluées sur un niveau, le reste par défaut. */
export function lookaheadAgent(w: Weights, depth: number): Agent {
  return {
    name: "anticipation",
    mulligan: () => false,
    chooseMain: () => 0,
    chooseGig: (_g, _p, options) => options.length - 1,
    chooseReaction: (g, p, reactions) => (depth >= 2 ? 0 : bestReaction(g, p, reactions, w, depth + 1, null)),
  };
}

/** Meilleure réaction sur un niveau ; avec `info` (partie réelle), l'information cachée est d'abord échantillonnée. */
export function bestReaction(g: GameState, p: PlayerId, reactions: Reaction[], w: Weights, depth: number, info: InfoContext | null): number {
  let best = 0;
  let bestScore = -Infinity;
  const base = info ? echantillonner(g, p, info, g.rng) : g;
  reactions.forEach((r, i) => {
    const c = cloneGame(base);
    c.depth = depth;
    c.agents = [lookaheadAgent(w, depth), lookaheadAgent(w, depth)];
    if (r.k !== "pass") applyReaction(c, p, r);
    resolveAttackNow(c);
    const score = evaluate(c, p, w);
    if (score > bestScore + 1e-9) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** `info` : ce que l'agent sait de son adversaire (par défaut, partie isolée sans hypothèse de méta). */
export function greedyAgent(opts: GreedyOptions = {}, info: InfoContext = { knowledge: INCONNUE, priors: [] }): Agent {
  const w = opts.weights ?? DEFAULT_WEIGHTS;
  const eps = opts.epsilon ?? 0;
  return {
    name: opts.name ?? "glouton",
    mulligan:
      opts.mulligan ??
      (opts.mulliganRule === "never"
        ? () => false
        : opts.mulliganRule
          ? ruleMulligan(opts.mulliganRule)
          : defaultMulligan),
    chooseGig: (g, p, options) => chooseGig(g, p, options, opts.gig ?? "eval", w),
    chooseReaction: (g, p, reactions) => bestReaction(g, p, reactions, opts.reactionWeights ?? w, 1, info),
    chooseMain: (g, p, actions) => {
      if (eps > 0 && g.rng() < eps) return Math.floor(g.rng() * actions.length);
      return greedyChoice(echantillonner(g, p, info, g.rng), p, actions, w, g.log);
    },
  };
}

/** Évaluation à un coup de chaque action, sur une position sans information cachée (déjà échantillonnée). */
export function greedyScores(base: GameState, p: PlayerId, actions: Action[], w: Weights, log: string[] | null = null): number[] {
  return actions.map((a) => {
    const c = cloneGame(base);
    c.depth = 1;
    c.agents = [lookaheadAgent(w, 1), lookaheadAgent(w, 1)];
    // Fin de tour : évaluée juste avant le tour adverse (même horizon que les autres actions).
    if (a.k === "end") finishTurn(c);
    else applyAction(c, a);
    const score = (a.k === "end" ? evaluateEndOfTurn(c, p, w) : evaluate(c, p, w)) + tieBreak(a);
    if (log && process.env.SIM_DEBUG) log.push(`    ? ${JSON.stringify(a)} = ${score.toFixed(2)} [${features(c, p).map((x) => x.toFixed(1)).join(" ")}]`);
    return score;
  });
}

/** Action de l'IA rapide : meilleure évaluation à un coup (la première à égalité). */
export function greedyChoice(base: GameState, p: PlayerId, actions: Action[], w: Weights, log: string[] | null = null): number {
  const scores = greedyScores(base, p, actions, w, log);
  return scores.indexOf(Math.max(...scores));
}

/** Départage : à valeur égale, agir plutôt que finir son tour. */
function tieBreak(a: Action) {
  return a.k === "end" ? -1e-6 : 0;
}

function chooseGig(g: GameState, p: PlayerId, options: number[], policy: GigPolicy, w: Weights): number {
  if (policy === "big-first") return options.indexOf(Math.max(...options));
  if (policy === "small-first") return options.indexOf(Math.min(...options));
  // Évaluation de la valeur moyenne : chaque face possible du dé est essayée.
  let best = 0;
  let bestScore = -Infinity;
  options.forEach((sides, i) => {
    let total = 0;
    for (let v = 1; v <= sides; v++) {
      const c = cloneGame(g);
      c.depth = 1;
      c.players[p].gigs.push({ sides, value: v });
      total += evaluate(c, p, w);
    }
    const score = total / sides;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}
