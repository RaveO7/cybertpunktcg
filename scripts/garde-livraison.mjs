// Règles de la garde de livraison (hook .claude/hooks/garde-livraison.mjs), sans effet de bord : seul le train
// pousse et fusionne, et seulement un code dont l'empreinte exacte a réussi la vérification train.

const ETATS_TERMINAUX = new Set(["termine", "echec", "annule"]);

/** Découpe une ligne de commande shell en commandes simples (&&, ||, ;, |, retours à la ligne), sans les chaînes citées. */
function commandes(ligne) {
  return ligne
    .replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, "''")
    .split(/&&|\|\||;|\||\n/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** `git [-C dir] push …` → { dossier, args } ou null. */
export function lirePush(ligne) {
  for (const commande of commandes(ligne)) {
    const m = /^git((?:\s+-[Cc]\s+\S+)*)\s+push\b(.*)$/.exec(commande);
    if (m) return { dossier: /-C\s+(\S+)/.exec(m[1])?.[1] ?? null, args: m[2].trim().split(/\s+/).filter(Boolean) };
  }
  return null;
}

/** `gh pr merge <n> … [--match-head-commit <sha>]` → { numero, sha } ou null. */
export function lireFusion(ligne) {
  for (const commande of commandes(ligne)) {
    const m = /^gh\s+pr\s+merge\b(.*)$/.exec(commande);
    if (!m) continue;
    const args = m[1].trim().split(/\s+/).filter(Boolean);
    const numero = args.find((a) => /^\d+$/.test(a)) ?? args.find((a) => /\/pull\/\d+/.test(a))?.match(/\/pull\/(\d+)/)?.[1] ?? null;
    const i = args.indexOf("--match-head-commit");
    return { numero: numero ? Number(numero) : null, sha: i >= 0 ? (args[i + 1] ?? null) : null };
  }
  return null;
}

/** Suppression d'une branche distante (`--delete`, `-d`, `:branche`) : toujours permise. */
export const estSuppression = (args) => args.some((a) => a === "--delete" || a === "-d" || /^:\S/.test(a));

/** Branche (ou référence) poussée : source du premier refspec explicite après le dépôt distant, sinon HEAD. */
export function sourcePoussee(args) {
  const positionnels = args.filter((a) => !a.startsWith("-"));
  const refspec = positionnels[1];
  if (!refspec) return "HEAD";
  return refspec.replace(/^\+/, "").split(":")[0] || "HEAD";
}

export const trainEnCours = (trains) => trains.find((t) => !ETATS_TERMINAUX.has(t.etat)) ?? null;
const numeroPr = (url) => Number(/\/pull\/(\d+)/.exec(url ?? "")?.[1] ?? NaN);

const CIRCUIT = "seul le train pousse et fusionne : marquer la tâche prête puis /livrer (docs/livraison.md)";

/**
 * @param {{ type: "push", branche: string, arbre: string | null, train: object | null, registre: object }
 *   | { type: "fusion", numero: number | null, sha: string | null, arbre: string | null, train: object | null, registre: object }} demande
 * @returns {{ ok: true } | { ok: false, message: string }}
 */
export function decider(demande) {
  const { train, registre, arbre } = demande;
  const verifie = Boolean(arbre && registre[arbre]?.train);
  if (demande.type === "push") {
    if (!train || demande.branche !== train.brancheTrain) return { ok: false, message: `push de « ${demande.branche} » refusé : ${CIRCUIT}.` };
    if (!verifie) {
      return { ok: false, message: `push du train refusé : ce code n'a pas réussi la vérification train. Lancer « node scripts/verify.mjs --train » puis repousser.` };
    }
    return { ok: true };
  }
  if (!train || !train.pr || demande.numero !== numeroPr(train.pr)) return { ok: false, message: `fusion de la PR ${demande.numero ?? "?"} refusée : ${CIRCUIT}.` };
  if (!demande.sha) return { ok: false, message: "fusion refusée : préciser --match-head-commit <sha vérifié> (le dernier commit poussé du train)." };
  if (!verifie) return { ok: false, message: `fusion refusée : le commit ${demande.sha.slice(0, 8)} n'a pas réussi la vérification train.` };
  return { ok: true };
}
