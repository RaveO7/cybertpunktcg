// Évaluateur de l'IA forte par réseaux : valeur de la position (probabilité de gagner) et priors des actions
// (softmax des logits de la tête politique), à partir de ce que voit le joueur.
import { readFileSync } from "node:fs";
import type { Evaluateur } from "../mcts/agent";
import { encodeAction, encodeState } from "./encodage";
import { lireModele, logits, softmax, tronc, valeur, type Modele } from "./modele";

export function networkEvaluator(m: Modele): Evaluateur {
  return {
    valeur: (g, p) => {
      if (g.winner === p) return 1;
      if (g.winner !== null) return 0;
      if (g.draw) return 0.5;
      return valeur(m, tronc(m, encodeState(g, p, m.vocab)));
    },
    priors: (g, p, actions) => {
      const h = tronc(m, encodeState(g, p, m.vocab));
      return softmax(logits(m, h, actions.map((a) => encodeAction(g, p, a, m.vocab))));
    },
  };
}

const cache = new Map<string, Modele>();

/** Modèle lu une seule fois par fil de calcul. */
export function modeleEnCache(file: string): Modele {
  let m = cache.get(file);
  if (!m) {
    m = lireModele(JSON.parse(readFileSync(file, "utf8")));
    cache.set(file, m);
  }
  return m;
}
