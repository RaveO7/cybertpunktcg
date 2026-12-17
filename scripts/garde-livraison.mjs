// Règles de la garde de livraison (hook .claude/hooks/garde-livraison.mjs), sans effet de bord : seul le train
// pousse et fusionne, et seulement un code dont l'empreinte exacte a réussi la vérification train.

const ETATS_TERMINAUX = new Set(["termine", "echec", "annule"]);

// Script passé à un autre shell (`bash -c "…"`, `powershell -Command '…'`) : son contenu est lu comme une ligne de plus.
const SOUS_SHELL = /\b(?:bash|sh|zsh|pwsh|powershell|cmd)(?:\.exe)?\s+(?:-\w+\s+)*(?:-c|-Command|\/c)\s+("(?:[^"\\]|\\.)*"|'[^']*')/gi;

/**
 * Découpe une ligne de commande shell en commandes simples (&&, ||, ;, |, &, parenthèses, retours à la ligne), sans
 * les chaînes citées (un message de commit qui parle de « git push » ne compte pas), scripts de sous-shell compris.
 */
function commandes(ligne) {
  const sousScripts = [...ligne.matchAll(SOUS_SHELL)].map((m) => m[1].slice(1, -1).replace(/\\"/g, '"'));
  const simples = ligne
    .replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, "''")
    .split(/&&|\|\||;|\||&|\(|\)|\n/)
    .map((part) => part.trim())
    .filter(Boolean);
  return [...simples, ...sousScripts.flatMap(commandes)];
}

// `git` précédé d'un préfixe (env X=1, chemin, call PowerShell…) et suivi d'options globales (-C dir, -c clé=v, --no-pager).
const GIT_PUSH = /(?:^|[\s\\/])git(?:\.exe)?((?:\s+(?:-[Cc]\s+\S+|--[\w-]+(?:=\S+)?))*)\s+push\b(.*)$/;

/** `git [options] push …` → { dossier, args } ou null. */
export function lirePush(ligne) {
  for (const commande of commandes(ligne)) {
    const m = GIT_PUSH.exec(commande);
    if (m) return { dossier: /-C\s+(\S+)/.exec(m[1])?.[1] ?? null, args: m[2].trim().split(/\s+/).filter(Boolean) };
  }
  return null;
}

/** Pousser autre chose que la branche vérifiée (tout, les étiquettes, en force) : jamais par le circuit. */
export const estPushLarge = (args) =>
  args.some((a) => /^(--all|--mirror|--tags|--force|--force-with-lease(=.*)?|--force-if-includes|-f|--prune)$/.test(a) || /^-[a-z]*f[a-z]*$/.test(a) || /^\+/.test(a));

/** Branche distante visée : destination du refspec (`src:dst`), sinon la source elle-même. */
export function destinationPoussee(args) {
  const refspec = args.filter((a) => !a.startsWith("-"))[1];
  if (!refspec) return null;
  const [source, destination] = refspec.replace(/^\+/, "").split(":");
  return (destination || source).replace(/^refs\/heads\//, "");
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
 * @param {{ type: "push", branche: string, destination: string | null, large: boolean, arbre: string | null, train: object | null, registre: object }
 *   | { type: "fusion", numero: number | null, sha: string | null, arbre: string | null, train: object | null, registre: object }} demande
 * @returns {{ ok: true } | { ok: false, message: string }}
 */
export function decider(demande) {
  const { train, registre, arbre } = demande;
  const verifie = Boolean(arbre && registre[arbre]?.train);
  if (demande.type === "push") {
    if (demande.large) return { ok: false, message: "push refusé : ni --all, --mirror, --tags, ni force (+, -f, --force…) ; le train pousse sa seule branche." };
    if (!train || demande.branche !== train.brancheTrain) return { ok: false, message: `push de « ${demande.branche} » refusé : ${CIRCUIT}.` };
    // `git push origin HEAD:main` depuis la branche du train : la destination doit rester la branche du train.
    if (demande.destination && demande.destination !== train.brancheTrain) {
      return { ok: false, message: `push vers « ${demande.destination} » refusé : le train ne pousse que sur sa branche, main se met à jour par la fusion de la PR.` };
    }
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
