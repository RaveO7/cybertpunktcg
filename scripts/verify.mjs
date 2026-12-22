// Vérification du code, en deux niveaux (circuit décrit dans docs/livraison.md) :
//
//   npm run verify                    rapide (fin de tâche) : typecheck, lint des fichiers modifiés depuis main,
//                                     Vitest liés ; aucun e2e
//   npm run verify -- --e2e           e2e (avant le push, par /livrer) : banc machine, puis typecheck, lint, Vitest
//                                     et e2e (desktop-chrome et pixel, en parallèle, build de production) ; complet,
//                                     ou ciblé sur la différence avec le dernier code vérifié (voir choisirMode)
//   --complet                         e2e : force la vérification complète, e2e sur les 4 appareils
//   --tous-appareils                  e2e : e2e sur les 4 appareils (iphone, pixel, desktop-chrome, desktop-safari),
//                                     vérification complète
//   --nuit                            vérification complète de tout le code (tous les e2e, 4 appareils), sans
//                                     différence avec main : lancée chaque nuit par scripts/verification-nuit.mjs
//   --list                            affiche seulement ce qui serait lancé
//   --instable-corrige "<fragment>"   retire un test corrigé de la liste des instables
//   --sans-reprise                    ignore (et efface) les étapes déjà réussies sur ce code : tout est relancé
//
// Reprise : chaque étape réussie (et chaque couple spec × appareil e2e) est notée au fur et à mesure pour cet arbre ;
// une vérification interrompue puis relancée sur le même code saute ce qui a réussi (scripts/verify-reprise.mjs).
//
// Un code (empreinte = arbre git, fichiers non suivis compris) déjà réussi à un niveau n'est jamais revérifié à ce
// niveau, quel que soit le dossier : registre commun dans <git-common-dir>/claude-verify (scripts/verify-registre.mjs).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os, { tmpdir } from "node:os";
import path from "node:path";
import { DOSSIER_BUILD_TRAIN, envServeur, portE2e } from "../tests/e2e/setup/serveur.mjs";
import { TOUS_APPAREILS, choisirAppareils } from "./appareils-e2e.mjs";
import { DOSSIER_BANC_RAPIDE, prendreBanc } from "./banc.mjs";
import { restaurerCache, sauvegarderCache } from "./cache-build.mjs";
import { commandeTypecheck, emplacementsCache, optionsCacheLint, purgerAnciens, restaurer, sauver } from "./cache-verif.mjs";
import { instablesPlaywright } from "./rapports-tests.mjs";
import { alignerSchemaLocal, passerEnWal } from "./schema-local.mjs";
import { schemaChangeIsAdditive } from "./schema-additif.mjs";
import { CODE, SCHEMA, choisirMode, selectionnerSpecs, specName, touchesConfig } from "./selection-tests.mjs";
import {
  aReussi,
  basesE2e,
  lireInstables,
  lireRegistre,
  noterInstables,
  noterReussite,
  retirerInstable,
} from "./verify-registre.mjs";
import {
  avecEtape,
  cellulesARejouer,
  empreinteE2e,
  empreinteEtape,
  etapeReussie,
  lancementsE2e,
  lireReprise,
  messageSaut,
  modifierReprise,
  sansArbre,
} from "./verify-reprise.mjs";

const args = process.argv.slice(2);
const valeur = (nom) => (args.includes(nom) ? (args[args.indexOf(nom) + 1] ?? "") : undefined);
// --nuit : vérification complète d'un code sans différence avec main (scripts/verification-nuit.mjs) : tous les e2e
// sur les 4 appareils, inscrite « complet » au registre.
const nuit = args.includes("--nuit");
const e2e = args.includes("--e2e") || nuit;
const listOnly = args.includes("--list");
// Appareils des e2e : desktop-chrome et pixel ; les quatre pour une vérification explicitement complète
// (--tous-appareils, ou --complet forcé à la main). --tous-appareils impose aussi le mode complet : une base
// vérifiée sur deux appareils ne dispense pas de rejouer le reste sur les quatre.
const tousAppareils = args.includes("--tous-appareils") || nuit;
const forcerComplet = args.includes("--complet") || tousAppareils;
const appareils = choisirAppareils({ tousAppareils, forcerComplet });

const git = (gitArgs, env) => {
  const result = spawnSync("git", gitArgs, { encoding: "utf8", env: { ...process.env, ...env } });
  if (result.status !== 0) throw new Error(`git ${gitArgs.join(" ")} : ${result.stderr.trim()}`);
  return result.stdout.trim();
};
const lines = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean);
const dossierVerif = path.join(git(["rev-parse", "--path-format=absolute", "--git-common-dir"]), "claude-verify");

if (args.includes("--instable-corrige")) {
  console.log(`${retirerInstable(dossierVerif, valeur("--instable-corrige"))} test(s) retiré(s) de la liste des instables.`);
  process.exit(0);
}

// ── Empreinte du code : arbre git de l'état actuel (suivis + non suivis non ignorés), via un index temporaire ──
function fingerprint() {
  const dir = mkdtempSync(path.join(tmpdir(), "verify-"));
  try {
    const env = { GIT_INDEX_FILE: path.join(dir, "index") };
    git(["read-tree", "HEAD"], env);
    git(["add", "-A"], env);
    return git(["write-tree"], env);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const niveau = e2e ? "e2e" : "rapide";
// Registre consulté avant le banc : un code déjà vérifié répond tout de suite, même pendant la vérification d'un autre.
const tree = fingerprint();
// La nuit, un code déjà vérifié en ciblé ne suffit pas : il faut l'inscription « complet ».
const dejaVerifie = () => !nuit && aReussi(lireRegistre(dossierVerif), tree, niveau, { tousAppareils: appareils.length === TOUS_APPAREILS.length });
if (!listOnly && dejaVerifie()) {
  console.log(`✓ déjà vérifié (${niveau}) : ce code a déjà réussi, rien à relancer`);
  process.exit(0);
}
if (!listOnly) {
  // Priorité basse (héritée par typecheck, lint, Vitest, build, e2e) : l'éditeur et le navigateur restent fluides
  // quand plusieurs sessions vérifient en même temps.
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  // E2e : une seule vérification lourde à la fois sur la machine. Rapide : deux à la fois, banc à part.
  if (e2e) await prendreBanc({ libelle: "verify --e2e" });
  else await prendreBanc({ libelle: "verify", dossier: DOSSIER_BANC_RAPIDE, places: 2 });
  // Une autre vérification du même code a pu aboutir pendant l'attente du banc : inutile de tout refaire.
  if (dejaVerifie()) {
    console.log(`✓ déjà vérifié (${niveau}) pendant l'attente du banc : rien à relancer`);
    process.exit(0);
  }
}
if (!listOnly) alignerSchemaLocal();
if (e2e && !listOnly) await passerEnWal();

// ── Fichiers modifiés depuis main ──
const baseRef = spawnSync("git", ["rev-parse", "--verify", "-q", "origin/main"]).status === 0 ? "origin/main" : "main";
const changesDepuisMain = [
  ...new Set([
    ...lines(git(["diff", "--name-only", git(["merge-base", "HEAD", baseRef])])),
    ...lines(git(["ls-files", "--others", "--exclude-standard"])),
  ]),
].map((file) => file.replaceAll("\\", "/"));

// ── Plan ──
const specsConnues = lines(git(["ls-files", "tests/e2e/*.spec.ts"]))
  .concat(changesDepuisMain.filter((f) => /^tests\/e2e\/[^/]+\.spec\.ts$/.test(f) && existsSync(f)))
  .map(specName);
const quote = (file) => `"${file}"`;
const cache = emplacementsCache(process.cwd(), dossierVerif);
const plan = e2e ? planE2e() : planRapide();

function planRapide() {
  if (changesDepuisMain.length === 0) return { etapes: [], specs: [], libelle: `rien à vérifier : aucun changement depuis ${baseRef}` };
  const code = changesDepuisMain.filter((f) => existsSync(f) && CODE.test(f));
  const config = touchesConfig(changesDepuisMain);
  const etapes = [];
  if (code.length || config) etapes.push(["typecheck", commandeTypecheck(cache)]);
  if (config) etapes.push(["lint", `npx eslint ${optionsCacheLint(cache)} --max-warnings 0`]);
  else if (code.length) etapes.push(["lint", `npx eslint ${optionsCacheLint(cache)} --no-warn-ignored --max-warnings 0 ${code.map(quote).join(" ")}`]);
  if (config) etapes.push(["vitest", "npx vitest run --maxWorkers=4"]);
  else if (code.length) etapes.push(["vitest (liés)", `npx vitest related --run --maxWorkers=4 --passWithNoTests ${code.map(quote).join(" ")}`]);
  return { etapes, specs: [], libelle: `Vérification rapide — ${changesDepuisMain.length} fichier(s) modifié(s) depuis ${baseRef}` };
}

function planE2e() {
  const vitestArgs = "--retry=1 --reporter=default --reporter=./scripts/vitest-instables.mjs";
  const registre = lireRegistre(dossierVerif);
  // Base vérifiée la plus proche : celle dont la différence avec le code actuel compte le moins de fichiers.
  let base = null;
  for (const arbre of basesE2e(registre)) {
    const diff = spawnSync("git", ["diff", "--name-only", arbre, tree], { encoding: "utf8" });
    if (diff.status !== 0) continue;
    const changes = lines(diff.stdout).map((f) => f.replaceAll("\\", "/"));
    if (!base || changes.length < base.changes.length) base = { arbre, changes };
  }
  // Le schéma n'est comparé que s'il a changé depuis la base vérifiée.
  const schemaAdditif = base?.changes.includes(SCHEMA) ? schemaChangeIsAdditive(git(["show", `${base.arbre}:${SCHEMA}`]), git(["show", `${tree}:${SCHEMA}`])) : false;
  const { mode, fichiers, raison, vitestDb } = choisirMode({
    changesDepuisMain,
    base,
    forcerComplet,
    schemaAdditif,
  });
  const code = fichiers.filter((f) => existsSync(f) && CODE.test(f));
  const etapes = [["typecheck", commandeTypecheck(cache)]];
  if (mode === "complet") {
    etapes.push(["lint", `npx eslint ${optionsCacheLint(cache)} --max-warnings 0`], ["vitest", `npx vitest run ${vitestArgs}`]);
  } else {
    if (code.length) etapes.push(["lint", `npx eslint ${optionsCacheLint(cache)} --no-warn-ignored --max-warnings 0 ${code.map(quote).join(" ")}`]);
    if (code.length) etapes.push(["vitest (liés)", `npx vitest related --run --passWithNoTests ${vitestArgs} ${code.map(quote).join(" ")}`]);
    // Schéma additif : les Vitest « liés » ne voient pas la base, toute la suite db est lancée à la place du complet.
    if (vitestDb) etapes.push(["vitest (projet db)", `npx vitest run --project db ${vitestArgs}`]);
  }
  const specs = nuit ? [...new Set(specsConnues)].sort() : selectionnerSpecs(fichiers, specsConnues).sort();
  return { mode, etapes, specs, libelle: `Vérification e2e (${mode} : ${raison})` };
}

console.log(plan.libelle);

// ── Reprise : ce qui a déjà réussi sur ce code (lu après l'attente du banc, voir verify-reprise.mjs) ──
const sansReprise = args.includes("--sans-reprise");
const lockfile = existsSync("package-lock.json") ? git(["hash-object", "package-lock.json"]) : "";
const reprise = sansReprise ? {} : lireReprise(dossierVerif);
const projetsE2e = appareils.flatMap((p) => [p, `${p}-serie`]);
const empreinteCellules = empreinteE2e({ arbre: tree, lockfile });
const empreinteDe = ([nom, commande]) => empreinteEtape({ arbre: tree, lockfile, nom, commande });
const restantsE2e = cellulesARejouer(reprise, tree, plan.specs, projetsE2e, empreinteCellules);
const cellulesTotal = plan.specs.length * projetsE2e.length;

if (listOnly) {
  for (const etape of plan.etapes) {
    const date = etapeReussie(reprise, tree, etape[0], empreinteDe(etape));
    console.log(`• ${etape[0]}${date ? ` — ${messageSaut(etape[0], date)}` : ""}\n    ${etape[1]}`);
  }
  const reste = restantsE2e.length < cellulesTotal ? ` — ${cellulesTotal - restantsE2e.length} couple(s) spec × appareil déjà réussi(s), ${restantsE2e.length} à rejouer` : "";
  console.log(plan.specs.length ? `• e2e ${plan.specs.join(", ")} (build de production, en parallèle)${reste}\n    appareils : ${appareils.join(", ")}` : "• e2e : aucun");
  process.exit(0);
}

// ── Exécution ──
if (sansReprise) modifierReprise(dossierVerif, (etat) => sansArbre(etat, tree));
purgerAnciens(dossierVerif, cache);
restaurer(cache.tsc);
restaurer(cache.eslint);
const rapportsDir = mkdtempSync(path.join(tmpdir(), "verify-rapports-"));
const vitestInstables = path.join(rapportsDir, "vitest-instables.json");
const playwrightJson = (index) => path.join(rapportsDir, `playwright-${index}.json`);

function run([name, command], env = {}) {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(command, {
      shell: true,
      env: { ...process.env, FORCE_COLOR: "0", CI: process.env.CI ?? "", VITEST_INSTABLES_FICHIER: vitestInstables, ...env },
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => resolve({ name, code, output, seconds: ((Date.now() - started) / 1000).toFixed(0) }));
  });
}
/** Étape lancée ; sa réussite est notée tout de suite (si le code n'a pas bougé), pas à la fin de la vérification. */
async function lancerEtape(etape) {
  const resultat = await run(etape);
  if (resultat.code === 0 && fingerprint() === tree) {
    modifierReprise(dossierVerif, (etat) => avecEtape(etat, tree, etape[0], empreinteDe(etape)));
  }
  return resultat;
}
const report = (results) => {
  for (const { name, code, seconds } of results) console.log(`${code === 0 ? "✓" : "✗"} ${name} (${seconds} s)`);
  for (const { name, output } of results.filter((result) => result.code !== 0)) {
    console.log(`\n── ${name} ──\n${output.trim().split("\n").slice(-80).join("\n")}`);
  }
  return results.every((result) => result.code === 0);
};

const port = portE2e();
const envE2e = envServeur({ databaseUrl: process.env.DATABASE_URL ?? "", baseURL: `http://localhost:${port}`, train: true });
// Étapes rapides et build e2e en parallèle (même environnement que le serveur de test), puis les e2e si tout passe.
// Le cache de build (Turbopack) est commun à tous les worktrees : restauré avant le build, resauvegardé s'il réussit.
const cacheBuild = {
  racineCommune: path.join(path.dirname(dossierVerif), "claude-build-cache"),
  dossierProjet: process.cwd(),
  distDir: DOSSIER_BUILD_TRAIN,
};
// Étapes et couples e2e déjà réussis sur ce code : sautés, en le disant.
const etapesALancer = plan.etapes.filter((etape) => {
  const date = etapeReussie(reprise, tree, etape[0], empreinteDe(etape));
  if (date) console.log(messageSaut(etape[0], date));
  return !date;
});
const e2eSautes = plan.specs.length > 0 && restantsE2e.length === 0;
const e2eAFaire = plan.specs.length > 0 && !e2eSautes;
if (e2eSautes) console.log(`✓ e2e ${plan.specs.join(", ")} déjà réussis (${cellulesTotal} couples spec × appareil), sautés`);
else if (e2eAFaire && restantsE2e.length < cellulesTotal) {
  console.log(`↻ e2e : ${cellulesTotal - restantsE2e.length} couple(s) spec × appareil déjà réussi(s), ${restantsE2e.length} à rejouer`);
}
if (e2eAFaire) console.log(`• ${restaurerCache(cacheBuild)}`);
const premiers = await Promise.all([
  ...etapesALancer.map((etape) => lancerEtape(etape)),
  ...(e2eAFaire ? [run(["build e2e", "npx next build"], envE2e)] : []),
]);
if (e2eAFaire && premiers.find((r) => r.name === "build e2e")?.code === 0) console.log(`• ${sauvegarderCache(cacheBuild)}`);
let ok = report(premiers);
// Caches sauvés seulement après une étape réussie : un échec ne doit pas figer un état douteux.
if (premiers.some((r) => r.name === "typecheck" && r.code === 0)) sauver(cache.tsc);
if (premiers.some((r) => r.name === "lint" && r.code === 0)) sauver(cache.eslint);
// Typecheck, lint et build verts : les e2e tournent même si des tests Vitest échouent, pour connaître tous les
// tests en échec d'un coup.
const prets = premiers.every((r) => r.code === 0 || r.name.startsWith("vitest"));
let instablesE2e = [];
if (prets && e2eAFaire) {
  // Rien de réussi : un seul lancement. Sinon : seulement les couples restants (voir lancementsE2e).
  const lancements = lancementsE2e(restantsE2e, plan.specs, projetsE2e);
  for (const [index, lancement] of lancements.entries()) {
    libererPort(port);
    const fichiersSpecs = lancement.specs.map((spec) => `tests/e2e/${spec}.spec.ts`).join(" ");
    const projetsLancement = lancement.projets.map((projet) => `--project=${projet}`).join(" ");
    const commande = `npx playwright test ${fichiersSpecs} ${projetsLancement}${lancement.sansDependances ? " --no-deps" : ""}`;
    const resultatE2e = await run([`e2e ${lancement.specs.join(", ")} (appareils : ${lancement.projets.join(", ")})`, commande], {
      E2E_MODE: "train",
      E2E_APPAREILS: appareils.join(","),
      PLAYWRIGHT_JSON_OUTPUT_FILE: playwrightJson(index),
      E2E_REPRISE_DOSSIER: dossierVerif,
      E2E_REPRISE_ARBRE: tree,
      E2E_REPRISE_EMPREINTE: empreinteCellules,
      E2E_REPRISE_SPECS: JSON.stringify(lancement.specs),
      E2E_REPRISE_PROJETS: JSON.stringify(lancement.projets),
    });
    instablesE2e = [...instablesE2e, ...instablesPlaywright(lireJsonSur(playwrightJson(index), { suites: [] }))];
    ok = report([resultatE2e]) && ok;
  }
} else if (e2eAFaire) console.log(`– e2e ${plan.specs.join(", ")} : non lancés (corriger d'abord les étapes en échec)`);

const instables = [...lireJsonSur(vitestInstables, []), ...instablesE2e];
if (instables.length) noterInstables(dossierVerif, instables);
rmSync(rapportsDir, { recursive: true, force: true });

// exitCode plutôt que process.exit : sur un tube (hook), process.exit coupe la sortie pas encore écrite.
if (!ok) process.exitCode = 1;
// Le code a pu changer pendant la vérification : on ne mémorise que l'empreinte vérifiée si elle tient encore.
else if (fingerprint() === tree) noterReussite(dossierVerif, tree, niveau, e2e ? { mode: plan.mode, appareils } : {});
// Le registre fait foi désormais (ou le code a bougé : ces résultats ne valent plus rien) : la reprise n'a plus d'objet.
if (ok) modifierReprise(dossierVerif, (etat) => sansArbre(etat, tree));
if (ok) console.log(`✓ vérification ${niveau} réussie`);
const connus = lireInstables(dossierVerif);
if (ok && e2e && connus.length) {
  console.log("⚠ tests instables (passés seulement à la relance) — à corriger :");
  for (const t of connus) console.log(`   ${t.occurrences}× ${t.fichier} › ${t.test}`);
}

// ── Rapports ──
function lireJsonSur(fichier, defaut) {
  try {
    return JSON.parse(readFileSync(fichier, "utf8"));
  } catch {
    // Rapport absent : l'étape n'a pas tourné (ou a planté avant de l'écrire), sa sortie dit déjà pourquoi.
    return defaut;
  }
}

/** Un serveur e2e resté d'une vérification interrompue occupe le port de ce dossier : on l'arrête s'il s'agit de Next. */
function libererPort(numero) {
  if (process.platform !== "win32") return;
  const ps = spawnSync(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      `Get-NetTCPConnection -LocalPort ${numero} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($_.OwningProcess)"; if ($p.CommandLine -match 'next') { Stop-Process -Id $p.ProcessId -Force; "arrêté $($p.ProcessId)" } }`,
    ],
    { encoding: "utf8" },
  );
  if (ps.stdout.trim()) console.log(`↻ port ${numero} : ancien serveur e2e ${ps.stdout.trim()}`);
}
