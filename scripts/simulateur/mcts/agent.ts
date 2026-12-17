// IA forte : recherche Monte-Carlo sur les enchaînements d'actions du tour (ISMCTS, arbre.ts). Chaque itération
// tire un échantillon de l'information cachée, descend dans l'arbre en rejouant ses actions, termine le tour puis
// joue le tour adverse avec l'IA rapide, évalue la position au début du tour suivant (évaluation de l'IA rapide
// ramenée à une probabilité, ou réseau de valeur) et remonte la valeur.
// Le mulligan reste celui de l'IA rapide ; réactions et dé de Gig aussi, sauf avec un réseau : ils sont alors
// choisis à un coup par sa valeur.
import { applyAction, applyReaction, cloneGame, legalActions, resolveAttackNow } from "../engine";
import { evaluate, greedyAgent, greedyChoice, greedyScores, lookaheadAgent, type GreedyOptions, DEFAULT_WEIGHTS } from "../ia";
import { echantillonner, type InfoContext } from "../information";
import type { Action, Agent, GameState, PlayerId, Reaction } from "../types";
import { actionKey, availableEdges, backup, finalChoice, newNode, selectEdge, withDirichlet, type Edge, type TreeNode } from "./arbre";

export type MctsOptions = {
  simulations: number;
  cPuct: number;
  /** Échelle de l'évaluation linéaire : probabilité de gagner ≈ σ(évaluation / T). */
  T: number;
  /** Auto-jeu : tirage selon les visites pendant les premiers tours, et bruit de Dirichlet à la racine. */
  temperature?: { tau: number; tours: number };
  dirichlet?: { alpha: number; eps: number };
};

/** Valeur d'une position pour p (probabilité de gagner) et priors des actions légales. */
export type Evaluateur = {
  valeur: (g: GameState, p: PlayerId) => number;
  priors: (g: GameState, p: PlayerId, actions: Action[]) => number[];
};

/** Décision enregistrée pour l'entraînement des réseaux : position, actions et visites de la racine. */
export type Enregistreur = (g: GameState, p: PlayerId, actions: Action[], visites: number[]) => void;

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
/** Au-delà, une branche est évaluée telle quelle (garde contre une suite d'actions sans fin). */
const MAX_PROFONDEUR = 40;

export function linearEvaluator(ia: GreedyOptions, T: number): Evaluateur {
  const w = ia.weights ?? DEFAULT_WEIGHTS;
  return {
    valeur: (g, p) => sigmoid(evaluate(g, p, w) / T),
    // Priors : choix à un coup de l'IA rapide, adoucis (la recherche part de ce que l'IA rapide jouerait), mêlés
    // d'un quart d'uniforme pour qu'un coup mal noté à un coup (attaque gagnante deux actions plus loin) reste exploré.
    priors: (g, p, actions) => softmax(greedyScores(g, p, actions, w).map((s) => s / TEMPERATURE_PRIORS)).map((x) => 0.75 * x + 0.25 / actions.length),
  };
}

/** Écart d'évaluation (en points de l'IA rapide) qui divise le prior d'une action par e. */
const TEMPERATURE_PRIORS = 3;

function softmax(xs: number[]): number[] {
  const m = Math.max(...xs);
  const e = xs.map((x) => Math.exp(x - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
}

/** Valeur moyenne d'un nœud, prise pour Q de ses arêtes pas encore visitées. */
function moyenne(node: TreeNode): number {
  let n = 0;
  let w = 0;
  for (const e of node.edges.values()) {
    n += e.n;
    w += e.w;
  }
  return n > 0 ? w / n : 0.5;
}

export type MctsAgentOptions = {
  ia: GreedyOptions;
  mcts: MctsOptions;
  info: InfoContext;
  evaluateur: Evaluateur;
  /** Réactions et dé de Gig jugés par l'évaluateur (réseau) plutôt que par l'IA rapide. */
  reactionsParEvaluateur: boolean;
  enregistrer?: Enregistreur;
};

function argmax(xs: number[]) {
  let best = 0;
  xs.forEach((x, i) => {
    if (x > xs[best] + 1e-12) best = i;
  });
  return best;
}

/** Réaction et dé de Gig choisis à un coup par la valeur de l'évaluateur, sur un échantillon de l'information cachée. */
function choixParValeur(o: MctsAgentOptions, w: number[]): Pick<Agent, "chooseReaction" | "chooseGig"> {
  return {
    chooseReaction: (g: GameState, p: PlayerId, reactions: Reaction[]) => {
      const base = echantillonner(g, p, o.info, g.rng);
      return argmax(
        reactions.map((r) => {
          const c = cloneGame(base);
          c.depth = 1;
          c.agents = [lookaheadAgent(w, 1), lookaheadAgent(w, 1)];
          if (r.k !== "pass") applyReaction(c, p, r);
          resolveAttackNow(c);
          return o.evaluateur.valeur(c, p);
        }),
      );
    },
    chooseGig: (g: GameState, p: PlayerId, options: number[]) =>
      argmax(
        options.map((sides) => {
          let total = 0;
          for (let v = 1; v <= sides; v++) {
            const c = cloneGame(g);
            c.depth = 1;
            c.players[p].gigs.push({ sides, value: v });
            total += o.evaluateur.valeur(c, p);
          }
          return total / sides;
        }),
      ),
  };
}

/**
 * Feuille : la fin du tour de p puis le tour adverse sont joués par l'IA rapide (sans information cachée : c est un
 * échantillon), et la position est évaluée au début du tour suivant de p : toutes les feuilles au même horizon.
 */
function deroule(c: GameState, p: PlayerId, w: number[], evaluateur: Evaluateur): number {
  let adverseVu = c.active !== p;
  for (let n = 0; c.winner === null && !c.draw && !(adverseVu && c.active === p) && n < 3 * MAX_PROFONDEUR; n++) {
    const acts = legalActions(c);
    applyAction(c, acts[acts.length === 1 ? 0 : greedyChoice(c, c.active, acts, w)]);
    adverseVu ||= c.active !== p;
  }
  return evaluateur.valeur(c, p);
}

export function mctsAgent(o: MctsAgentOptions): Agent {
  const rapide = greedyAgent(o.ia, o.info);
  const w = o.ia.weights ?? DEFAULT_WEIGHTS;
  return {
    ...rapide,
    ...(o.reactionsParEvaluateur ? choixParValeur(o, w) : {}),
    name: "forte",
    chooseMain: (g, p, actions) => {
      const root = newNode();
      let rootPriors = o.evaluateur.priors(echantillonner(g, p, o.info, g.rng), p, actions);
      if (o.mcts.dirichlet) rootPriors = withDirichlet(rootPriors, o.mcts.dirichlet.alpha, o.mcts.dirichlet.eps, g.rng);
      for (let s = 0; s < o.mcts.simulations; s++) {
        const c = echantillonner(g, p, o.info, g.rng);
        c.depth = 1;
        c.agents = [lookaheadAgent(w, 1), lookaheadAgent(w, 1)];
        let node = root;
        const path: Edge[] = [];
        let value = 0.5;
        for (let depth = 0; ; depth++) {
          const acts = node === root ? actions : legalActions(c);
          const edges = availableEdges(node, acts, () => (node === root ? rootPriors : o.evaluateur.priors(c, p, acts)));
          const i = selectEdge(edges, o.mcts.cPuct, moyenne(node));
          const e = edges[i];
          const a = acts[i];
          const firstVisit = e.n === 0;
          path.push(e);
          if (a.k === "end") {
            // Le tour adverse est joué par l'IA rapide sur l'échantillon, puis la position est évaluée au début du
            // tour suivant ; à valeur égale, agir plutôt que finir (comme l'IA rapide).
            applyAction(c, a);
            value = deroule(c, p, w, o.evaluateur) - 1e-9;
            break;
          }
          applyAction(c, a);
          if (firstVisit || c.winner !== null || c.draw || c.active !== p || depth >= MAX_PROFONDEUR) {
            value = deroule(c, p, w, o.evaluateur);
            break;
          }
          e.child ??= newNode();
          node = e.child;
        }
        backup(path, value);
      }
      const edges = actions.map((a, i): Edge => root.edges.get(actionKey(a)) ?? { key: actionKey(a), prior: rootPriors[i], n: 0, w: 0, avail: 0, child: null });
      o.enregistrer?.(g, p, actions, edges.map((e) => e.n));
      const own = g.players[p].turnsTaken;
      const tau = o.mcts.temperature && own <= o.mcts.temperature.tours ? o.mcts.temperature.tau : 0;
      return finalChoice(edges, tau, g.rng);
    },
  };
}
