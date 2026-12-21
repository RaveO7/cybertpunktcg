// Vérification du code, en deux niveaux (circuit décrit dans docs/livraison.md) :
//
//   npm run verify                    rapide (fin de tâche) : typecheck, lint des fichiers modifiés depuis main,
//                                     Vitest liés ; aucun e2e
//   npm run verify -- --train         train (branche assemblée, par le conducteur) : banc machine, puis typecheck,
//                                     lint, Vitest et e2e (desktop-chrome et pixel, en parallèle, build de production) ;
//                                     complet, ou ciblé sur la différence avec le dernier code vérifié (voir choisirMode)
//   --complet                         train : force la vérification complète, e2e sur les 4 appareils
//   --tous-appareils                  train : e2e sur les 4 appareils (iphone, pixel, desktop-chrome, desktop-safari),
//                                     vérification complète (vérification de nuit)
//   --inclure a.spec.ts,x.test.ts     train : ajoute des tests (échecs connus d'un wagon)
//   --seulement a.spec.ts,x.test.ts   train : ne lance que ces tests (attribution d'un échec), rien n'est mémorisé
//   --list                            affiche seulement ce qui serait lancé
//   --instable-corrige "<fragment>"   retire un test corrigé de la liste des instables
//
// Un code (empreinte = arbre git, fichiers non suivis compris) déjà réussi à un niveau n'est jamais revérifié à ce
// niveau, quel que soit le dossier : registre commun dans <git-common-dir>/claude-verify (scripts/verify-registre.mjs).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { envServeur, portE2e } from "../tests/e2e/setup/serveur.mjs";
import { TOUS_APPAREILS, choisirAppareils } from "./appareils-e2e.mjs";
import { prendreBanc } from "./banc.mjs";
import { extrairePlaywright, extraireVitest } from "./rapports-tests.mjs";
import { alignerSchemaLocal, passerEnWal } from "./schema-local.mjs";
import { CODE, choisirMode, selectionnerSpecs, specName, touchesConfig } from "./selection-tests.mjs";
import {
  aReussi,
  basesTrain,
  completCeJour,
  lireDernierEchec,
  lireInstables,
  lireRegistre,
  noterDernierEchec,
  noterInstables,
  noterReussite,
  retirerInstable,
} from "./verify-registre.mjs";

const args = process.argv.slice(2);
const valeur = (nom) => (args.includes(nom) ? (args[args.indexOf(nom) + 1] ?? "") : undefined);
const liste = (texte) => (texte ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const seulement = liste(valeur("--seulement"));
const train = args.includes("--train") || seulement.length > 0;
const listOnly = args.includes("--list");
const inclure = liste(valeur("--inclure"));
// Appareils des e2e : desktop-chrome et pixel ; les quatre pour une vérification explicitement complète
// (--tous-appareils, ou --complet forcé à la main). --tous-appareils impose aussi le mode complet : une base
// vérifiée sur deux appareils ne dispense pas de rejouer le reste sur les quatre.
const tousAppareils = args.includes("--tous-appareils");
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

const niveau = train ? "train" : "rapide";
// Registre consulté avant le banc : un code déjà vérifié répond tout de suite, même pendant le train d'un autre.
const tree = fingerprint();
if (!listOnly && !seulement.length && aReussi(lireRegistre(dossierVerif), tree, niveau, { tousAppareils: appareils.length === TOUS_APPAREILS.length })) {
  console.log(`✓ déjà vérifié (${niveau}) : ce code a déjà réussi, rien à relancer`);
  process.exit(0);
}
// Le banc ne sert qu'au niveau train : une seule vérification lourde à la fois sur la machine.
if (train && !listOnly) await prendreBanc({ libelle: `verify ${seulement.length ? "--seulement" : "--train"}` });
if (!listOnly) alignerSchemaLocal();
if (train && !listOnly) await passerEnWal();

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
// « decks » ou « tests/e2e/decks.spec.ts » : une spec e2e ; un chemin en .test.ts : un fichier Vitest.
const estSpec = (x) => x.endsWith(".spec.ts") || !x.includes("/");
const plan = train ? planTrain() : planRapide();

function planRapide() {
  if (changesDepuisMain.length === 0) return { etapes: [], specs: [], libelle: `rien à vérifier : aucun changement depuis ${baseRef}` };
  const code = changesDepuisMain.filter((f) => existsSync(f) && CODE.test(f));
  const config = touchesConfig(changesDepuisMain);
  const etapes = [];
  if (code.length || config) etapes.push(["typecheck", "npx next typegen && npx tsc --noEmit"]);
  if (config) etapes.push(["lint", "npx eslint --max-warnings 0"]);
  else if (code.length) etapes.push(["lint", `npx eslint --no-warn-ignored --max-warnings 0 ${code.map(quote).join(" ")}`]);
  if (config) etapes.push(["vitest", "npx vitest run"]);
  else if (code.length) etapes.push(["vitest (liés)", `npx vitest related --run --passWithNoTests ${code.map(quote).join(" ")}`]);
  return { etapes, specs: [], libelle: `Vérification rapide — ${changesDepuisMain.length} fichier(s) modifié(s) depuis ${baseRef}` };
}

function planTrain() {
  const vitestArgs = "--retry=1 --reporter=default --reporter=json --reporter=./scripts/vitest-instables.mjs";
  if (seulement.length) {
    const tests = seulement.filter((x) => !estSpec(x));
    return {
      mode: "seulement",
      etapes: tests.length ? [["vitest (rejeu)", `npx vitest run ${vitestArgs} ${tests.map(quote).join(" ")}`]] : [],
      specs: seulement.filter(estSpec).map(specName),
      libelle: `Rejeu de ${seulement.length} test(s)`,
    };
  }
  const registre = lireRegistre(dossierVerif);
  // Dernier échec attribuable (train relancé sans son fautif) : base possible, à condition de rejouer ses tests en échec.
  const echec = lireDernierEchec(dossierVerif);
  const baseEchec = echec?.attribuable && echec.arbre !== tree ? echec.arbre : null;
  // Base vérifiée la plus proche : celle dont la différence avec le code actuel compte le moins de fichiers.
  let base = null;
  for (const arbre of [...basesTrain(registre), ...(baseEchec ? [baseEchec] : [])]) {
    const diff = spawnSync("git", ["diff", "--name-only", arbre, tree], { encoding: "utf8" });
    if (diff.status !== 0) continue;
    const changes = lines(diff.stdout).map((f) => f.replaceAll("\\", "/"));
    if (!base || changes.length < base.changes.length) base = { arbre, changes };
  }
  const { mode, fichiers, raison } = choisirMode({
    changesDepuisMain,
    base,
    completCeJour: completCeJour(registre),
    forcerComplet,
  });
  const code = fichiers.filter((f) => existsSync(f) && CODE.test(f));
  // Base = l'échec : ses tests en échec sont repris d'office (« échecs connus »), en plus de --inclure.
  const connus = mode === "cible" && base?.arbre === baseEchec ? [...echec.vitest.map((e) => e.fichier), ...echec.e2e.map((e) => e.spec)] : [];
  const aInclure = [...new Set([...inclure, ...connus])];
  const testsInclus = aInclure.filter((x) => !estSpec(x));
  const etapes = [["typecheck", "npx next typegen && npx tsc --noEmit"]];
  if (mode === "complet") {
    etapes.push(["lint", "npx eslint --max-warnings 0"], ["vitest", `npx vitest run ${vitestArgs}`]);
  } else {
    if (code.length) etapes.push(["lint", `npx eslint --no-warn-ignored --max-warnings 0 ${code.map(quote).join(" ")}`]);
    if (code.length) etapes.push(["vitest (liés)", `npx vitest related --run --passWithNoTests ${vitestArgs} ${code.map(quote).join(" ")}`]);
    if (testsInclus.length) etapes.push(["vitest (échecs connus)", `npx vitest run ${vitestArgs} ${testsInclus.map(quote).join(" ")}`]);
  }
  const specs = [...new Set([...selectionnerSpecs(fichiers, specsConnues), ...aInclure.filter(estSpec).map(specName)])].sort();
  const depuisEchec = connus.length ? `, depuis le dernier échec : ${connus.length} test(s) en échec repris` : "";
  return { mode, etapes, specs, libelle: `Vérification train (${mode} : ${raison}${depuisEchec})` };
}

console.log(plan.libelle);
if (listOnly) {
  for (const [name, command] of plan.etapes) console.log(`• ${name}\n    ${command}`);
  console.log(plan.specs.length ? `• e2e ${plan.specs.join(", ")} (build de production, en parallèle)\n    appareils : ${appareils.join(", ")}` : "• e2e : aucun");
  process.exit(0);
}

// ── Exécution ──
const rapportsDir = mkdtempSync(path.join(tmpdir(), "verify-rapports-"));
const vitestInstables = path.join(rapportsDir, "vitest-instables.json");
const playwrightJson = path.join(rapportsDir, "playwright.json");
const vitestJson = (index) => path.join(rapportsDir, `vitest-${index}.json`);
// Chaque étape vitest écrit son propre rapport JSON.
const etapes = plan.etapes.map(([name, command], index) =>
  command.includes("--reporter=json") ? [name, `${command} --outputFile.json=${quote(vitestJson(index))}`] : [name, command],
);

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
const premiers = await Promise.all([
  ...etapes.map((etape) => run(etape)),
  ...(plan.specs.length ? [run(["build e2e", "npx next build"], envE2e)] : []),
]);
let ok = report(premiers);
// Typecheck, lint et build verts : les e2e tournent même si des tests Vitest échouent, pour connaître tous les
// tests en échec d'un coup (attribution au wagon fautif sans relance).
const prets = premiers.every((r) => r.code === 0 || r.name.startsWith("vitest"));
let e2eRapport = { echecs: [], instables: [] };
// e2e allés au bout (réussis, ou échecs listés dans le rapport) : pas un serveur qui ne démarre pas.
let e2eComplets = !plan.specs.length;
if (prets && plan.specs.length) {
  libererPort(port);
  const projets = appareils.flatMap((p) => [p, `${p}-serie`]);
  const fichiersSpecs = plan.specs.map((s) => `tests/e2e/${s}.spec.ts`).join(" ");
  console.log(`appareils : ${appareils.join(", ")}`);
  const e2e = await run([`e2e ${plan.specs.join(", ")} (appareils : ${appareils.join(", ")})`, `npx playwright test ${fichiersSpecs} ${projets.map((p) => `--project=${p}`).join(" ")}`], {
    E2E_MODE: "train",
    E2E_APPAREILS: appareils.join(","),
    PLAYWRIGHT_JSON_OUTPUT_FILE: playwrightJson,
  });
  e2eRapport = lirePlaywright(playwrightJson);
  e2eComplets = e2e.code === 0 || e2eRapport.echecs.length > 0;
  ok = report([e2e]) && ok;
} else if (plan.specs.length) console.log(`– e2e ${plan.specs.join(", ")} : non lancés (corriger d'abord les étapes en échec)`);

const echecsVitest = lireVitestEchecs();
const instables = [...lireJsonSur(vitestInstables, []), ...e2eRapport.instables];
if (instables.length) noterInstables(dossierVerif, instables);
rmSync(rapportsDir, { recursive: true, force: true });

if (!ok) {
  if (plan.mode !== "seulement") {
    // Échec « attribuable » : tout a tourné (typecheck, lint, build, e2e) et seuls des tests listés ont échoué. Le reste
    // de ce code est alors vérifié : il sert de base au train relancé sans le fautif (ne rejouer que la différence).
    const attribuable = prets && e2eComplets && echecsVitest.length + e2eRapport.echecs.length > 0;
    noterDernierEchec(dossierVerif, { arbre: tree, date: new Date().toISOString(), attribuable, vitest: echecsVitest, e2e: e2eRapport.echecs });
  }
  process.exit(1);
}
// Le code a pu changer pendant la vérification : on ne mémorise que l'empreinte vérifiée si elle tient encore.
if (plan.mode !== "seulement" && fingerprint() === tree) {
  noterReussite(dossierVerif, tree, niveau, train ? { mode: plan.mode, commit: git(["rev-parse", "HEAD"]), appareils } : {});
}
console.log(`✓ vérification ${niveau} réussie`);
const connus = lireInstables(dossierVerif);
if (train && connus.length) {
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

/** Tests e2e en échec définitif et instables, depuis le rapport JSON de Playwright. */
function lirePlaywright(fichier) {
  return extrairePlaywright(lireJsonSur(fichier, { suites: [] }));
}

/** Tests Vitest en échec définitif, depuis les rapports JSON des étapes vitest. */
function lireVitestEchecs() {
  return etapes.flatMap((_, index) => extraireVitest(lireJsonSur(vitestJson(index), { testResults: [] }), process.cwd()));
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
