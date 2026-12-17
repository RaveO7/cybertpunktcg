// Hook PreToolUse (Bash, PowerShell) : garde de livraison, instantanée (ne lance aucune vérification).
// - `git push` : seulement la branche du train en cours, et seulement si l'empreinte exacte du commit poussé a
//   réussi la vérification train (registre commun, scripts/verify-registre.mjs). Suppression de branche : permise.
// - `gh pr merge` : seulement la PR du train en cours, avec --match-head-commit d'un commit vérifié train.
// Règles : scripts/garde-livraison.mjs ; circuit : docs/livraison.md.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const input = JSON.parse(readFileSync(0, "utf8"));
const ligne = String(input.tool_input?.command ?? "");
if (!/\bgit\b[^\n]*\bpush\b|\bgh\s+pr\s+merge\b/.test(ligne)) process.exit(0);

const cwd = input.cwd && existsSync(input.cwd) ? input.cwd : process.cwd();
const git = (args, dir = cwd) => {
  const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
};
const racine = git(["rev-parse", "--show-toplevel"]);
if (!racine || !existsSync(path.join(racine, "scripts", "garde-livraison.mjs"))) process.exit(0);
// Règles illisibles (erreur de syntaxe en cours d'édition…) : on refuse plutôt que de laisser passer (code 2).
const regles = await import(pathToFileURL(path.join(racine, "scripts", "garde-livraison.mjs")).href).catch((error) => {
  console.error(`Garde de livraison : règles illisibles (${error.message}), push et fusion refusés.`);
  process.exit(2);
});

const commun = git(["rev-parse", "--path-format=absolute", "--git-common-dir"]);
const lireJson = (fichier, defaut) => {
  try {
    return JSON.parse(readFileSync(fichier, "utf8"));
  } catch {
    // Absent (aucun train, aucun registre) : la décision se prend sur un état vide, donc refuse.
    return defaut;
  }
};
const dossierTrains = path.join(commun, "claude-train", "trains");
const trains = existsSync(dossierTrains) ? readdirSync(dossierTrains).filter((f) => f.endsWith(".json")).map((f) => lireJson(path.join(dossierTrains, f), {})) : [];
const train = regles.trainEnCours(trains);
const registre = lireJson(path.join(commun, "claude-verify", "registre.json"), {});

const refuser = (message) => {
  console.error(`Garde de livraison : ${message}`);
  process.exit(2);
};

const push = regles.lirePush(ligne);
if (push) {
  if (regles.estSuppression(push.args)) process.exit(0);
  const dossier = push.dossier ? path.resolve(cwd, push.dossier) : cwd;
  const source = regles.sourcePoussee(push.args);
  const branche = source === "HEAD" ? git(["rev-parse", "--abbrev-ref", "HEAD"], dossier) : source;
  const arbre = git(["rev-parse", `${source}^{tree}`], dossier);
  const decision = regles.decider({
    type: "push",
    branche,
    destination: regles.destinationPoussee(push.args),
    large: regles.estPushLarge(push.args),
    arbre,
    train,
    registre,
  });
  if (!decision.ok) refuser(decision.message);
}

const fusion = regles.lireFusion(ligne);
if (fusion) {
  const arbre = fusion.sha ? git(["rev-parse", `${fusion.sha}^{tree}`]) : null;
  const decision = regles.decider({ type: "fusion", numero: fusion.numero, sha: fusion.sha, arbre, train, registre });
  if (!decision.ok) refuser(decision.message);
}
process.exit(0);
