// Arbre de recherche Monte-Carlo « boucle ouverte » à information cachée (ISMCTS) : un nœud par suite d'actions
// du joueur pendant son tour, des arêtes identifiées par une clé stable d'action. Chaque itération part d'un
// nouvel échantillon de l'information cachée ; une arête n'est comparée qu'aux itérations où elle était légale
// (compteur de disponibilité), car une pioche en cours de tour change les actions possibles.
import type { Action } from "../types";

export type Edge = { key: string; prior: number; n: number; w: number; avail: number; child: TreeNode | null };
export type TreeNode = { edges: Map<string, Edge> };

export const newNode = (): TreeNode => ({ edges: new Map() });

/** Clé stable d'une action : les uids survivent au clonage et les cibles adverses sont publiques. */
export const actionKey = (a: Action) => JSON.stringify(a);

/** Arêtes disponibles dans l'échantillon courant (créées au premier passage avec leur prior, calculé seulement alors). */
export function availableEdges(node: TreeNode, actions: Action[], priors: () => number[]): Edge[] {
  let ps: number[] | null = null;
  return actions.map((a, i) => {
    const key = actionKey(a);
    let e = node.edges.get(key);
    if (!e) {
      ps ??= priors();
      e = { key, prior: ps[i], n: 0, w: 0, avail: 0, child: null };
      node.edges.set(key, e);
    }
    e.avail++;
    return e;
  });
}

/**
 * PUCT avec disponibilité : Q + c·P·√(disponibilités) / (1 + n). Une arête jamais visitée prend pour Q la valeur
 * moyenne du nœud (`fpu`) : les priors décident de l'ordre d'exploration.
 */
export function selectEdge(edges: Edge[], cPuct: number, fpu: number): number {
  let best = 0;
  let bestScore = -Infinity;
  edges.forEach((e, i) => {
    const score = (e.n === 0 ? fpu : e.w / e.n) + (cPuct * e.prior * Math.sqrt(e.avail)) / (1 + e.n);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

export function backup(path: Edge[], value: number) {
  for (const e of path) {
    e.n++;
    e.w += value;
  }
}

function gamma(alpha: number, rng: () => number): number {
  // Marsaglia-Tsang ; alpha < 1 ramené à alpha + 1.
  if (alpha < 1) return gamma(alpha + 1, rng) * Math.pow(rng(), 1 / alpha);
  const d = alpha - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      const u1 = Math.max(1e-12, rng());
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * rng());
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng();
    if (Math.log(Math.max(1e-12, u)) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}

/** Bruit de Dirichlet mêlé aux priors de la racine (exploration de l'auto-jeu, comme AlphaZero). */
export function withDirichlet(priors: number[], alpha: number, eps: number, rng: () => number): number[] {
  const noise = priors.map(() => gamma(alpha, rng));
  const total = noise.reduce((s, x) => s + x, 0) || 1;
  return priors.map((p, i) => (1 - eps) * p + (eps * noise[i]) / total);
}

/**
 * Choix final parmi les actions de la racine : la plus visitée (à égalité, la meilleure valeur, puis la
 * première), ou un tirage proportionnel à visites^(1/τ) si une température est donnée (auto-jeu).
 */
export function finalChoice(edges: Edge[], temperature: number, rng: () => number): number {
  if (temperature > 0) {
    const weights = edges.map((e) => Math.pow(e.n, 1 / temperature));
    const total = weights.reduce((s, x) => s + x, 0);
    if (total > 0) {
      let r = rng() * total;
      for (let i = 0; i < edges.length; i++) {
        r -= weights[i];
        if (r <= 0) return i;
      }
    }
  }
  let best = 0;
  edges.forEach((e, i) => {
    const b = edges[best];
    const q = (x: Edge) => (x.n ? x.w / x.n : -Infinity);
    if (e.n > b.n || (e.n === b.n && q(e) > q(b))) best = i;
  });
  return best;
}
