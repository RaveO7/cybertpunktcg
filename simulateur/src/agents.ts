// Description sérialisable d'une IA (transmise aux fils de calcul) et création de l'agent correspondant.
// « rapide » : IA gloutonne apprise par population ; « forte » : recherche Monte-Carlo (mcts/), évaluée par
// l'évaluation de l'IA rapide ou, si un réseau est donné, par ses têtes valeur et politique.
import { greedyAgent, type GreedyOptions } from "./ia";
import type { InfoContext, Prior } from "./information";
import { linearEvaluator, mctsAgent, type Enregistreur, type MctsOptions } from "./mcts/agent";
import { modeleEnCache, networkEvaluator } from "./reseau/evaluateur";
import type { Agent, CardDef } from "./types";

export type AgentSpec = { niveau: "rapide"; ia: GreedyOptions } | { niveau: "forte"; ia: GreedyOptions; mcts: MctsOptions; reseau: string | null };

/** Ce que partagent toutes les parties d'un fil de calcul : cartes et decks méta (hypothèses de liste). */
export type SimContext = { defs: Map<string, CardDef>; priors: Prior[] };

export const rapide = (ia: GreedyOptions): AgentSpec => ({ niveau: "rapide", ia });

export function makeAgent(spec: AgentSpec, info: InfoContext, enregistrer?: Enregistreur): Agent {
  if (spec.niveau === "rapide") return greedyAgent(spec.ia, info);
  const reseau = spec.reseau === null ? null : modeleEnCache(spec.reseau);
  return mctsAgent({
    ia: spec.ia,
    mcts: spec.mcts,
    info,
    evaluateur: reseau ? networkEvaluator(reseau) : linearEvaluator(spec.ia, spec.mcts.T),
    reactionsParEvaluateur: reseau !== null,
    enregistrer,
  });
}
