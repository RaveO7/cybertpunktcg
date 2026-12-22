// Vérification complète de origin/main, lancée chaque nuit (tâche planifiée, scripts/installer-verification-nuit.ps1) :
// la première vérification e2e de la journée est alors ciblée au lieu d'une vérification complète de ~25 min (docs/livraison.md).
//
//   node scripts/verification-nuit.mjs             prépare le worktree .claude/worktrees/verif-nuit puis vérifie
//   node scripts/verification-nuit.mjs --dry-run   affiche les étapes sans rien modifier ni lancer
//   node scripts/verification-nuit.mjs --force     vérifie même si une vérification complète a déjà eu lieu ce jour
//
// Journal : <dossier temporaire>/verification-nuit/<date>.log. Jamais de base distante (DATABASE_URL = file:…).
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { databaseUrlEffective, estBaseLocale, etapesPreparation } from "./nuit-preparation.mjs";
import { completCeJour, lireRegistre } from "./verify-registre.mjs";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const force = args.includes("--force");

const git = (gitArgs, cwd) => {
  const r = spawnSync("git", gitArgs, { cwd, encoding: "utf8" });
  return { ok: r.status === 0, out: (r.stdout ?? "").trim(), err: (r.stderr ?? "").trim() };
};
const gitOuErreur = (gitArgs, cwd) => {
  const r = git(gitArgs, cwd);
  if (!r.ok) throw new Error(`git ${gitArgs.join(" ")} : ${r.err}`);
  return r.out;
};
// Lettre de lecteur en majuscule : une session VS Code en « c: » minuscule charge deux copies de Vitest.
const majuscule = (chemin) => chemin.replace(/^[a-z]:/, (lettre) => lettre.toUpperCase());

const commonDir = gitOuErreur(["rev-parse", "--path-format=absolute", "--git-common-dir"], path.dirname(fileURLToPath(import.meta.url)));
const racine = majuscule(path.resolve(path.dirname(commonDir)));
const dossierWorktree = path.join(racine, ".claude", "worktrees", "verif-nuit");
const dossierRegistre = path.join(commonDir, "claude-verify");

// ── Journal : console et fichier du jour, hors du dépôt ──
const dossierLogs = path.join(os.tmpdir(), "verification-nuit");
const fichierLog = path.join(dossierLogs, `${new Date().toLocaleDateString("sv-SE")}.log`);
let flux = null;
if (!dryRun) {
  mkdirSync(dossierLogs, { recursive: true });
  flux = createWriteStream(fichierLog, { flags: "a" });
}
const ecrire = (texte) => {
  process.stdout.write(texte);
  flux?.write(texte);
};
const journal = (message) => ecrire(`[${new Date().toLocaleTimeString("sv-SE")}] ${message}\n`);

/** Lance une commande dans `cwd`, sortie recopiée au journal ; renvoie son code de sortie. */
function lancer(commande, cwd, env = {}) {
  return new Promise((resolve) => {
    const enfant = spawn(commande, { cwd, shell: true, env: { ...process.env, FORCE_COLOR: "0", ...env } });
    enfant.stdout.on("data", ecrire);
    enfant.stderr.on("data", ecrire);
    enfant.on("close", (code) => resolve(code ?? 1));
  });
}

function lireEnv(dossier, nom) {
  const fichier = path.join(dossier, nom);
  return existsSync(fichier) ? parseEnv(readFileSync(fichier, "utf8")) : {};
}

/** DATABASE_URL telle que la verrait la vérification : processus, puis .env.local, puis .env (comme Next). */
const urlBase = (dossier) => databaseUrlEffective([process.env, lireEnv(dossier, ".env.local"), lireEnv(dossier, ".env")]);

function worktreeEnregistre() {
  const liste = gitOuErreur(["worktree", "list", "--porcelain"], racine);
  return liste
    .split(/\r?\n/)
    .filter((ligne) => ligne.startsWith("worktree "))
    .some((ligne) => path.resolve(ligne.slice("worktree ".length)).toLowerCase() === dossierWorktree.toLowerCase());
}

function lireEtat() {
  const worktreeExiste = worktreeEnregistre() && existsSync(dossierWorktree);
  const gitDir = worktreeExiste ? gitOuErreur(["rev-parse", "--path-format=absolute", "--git-dir"], dossierWorktree) : "";
  const lire = (fichier) => (gitDir && existsSync(path.join(gitDir, fichier)) ? readFileSync(path.join(gitDir, fichier), "utf8").trim() : "");
  const lock = path.join(dossierWorktree, "package-lock.json");
  return {
    gitDir,
    worktreeExiste,
    nodeModulesExiste: worktreeExiste && existsSync(path.join(dossierWorktree, "node_modules")),
    empreinteLock: worktreeExiste && existsSync(lock) ? createHash("sha256").update(readFileSync(lock)).digest("hex") : "",
    empreinteNotee: lire("verif-nuit-lock"),
    setupFait: lire("verif-nuit-setup") !== "",
  };
}

/** Fichiers locaux non suivis (.worktreeinclude) copiés depuis le dossier principal s'ils manquent (base SQLite, .env…). */
function copierFichiersLocaux() {
  const inclusion = [path.join(dossierWorktree, ".worktreeinclude"), path.join(racine, ".worktreeinclude")].find(existsSync);
  if (!inclusion) return;
  for (const brut of readFileSync(inclusion, "utf8").split(/\r?\n/)) {
    const rel = brut.replace(/#.*/, "").trim().replace(/^\/+|\/+$/g, "");
    if (!rel || rel.includes("*")) continue;
    const source = path.join(racine, rel);
    const cible = path.join(dossierWorktree, rel);
    if (existsSync(source) && !existsSync(cible)) {
      mkdirSync(path.dirname(cible), { recursive: true });
      cpSync(source, cible, { recursive: true });
      journal(`copié ${rel}`);
    }
  }
}

async function commande(libelle, cmd, cwd, env) {
  journal(`▶ ${libelle}`);
  const code = await lancer(cmd, cwd, env);
  if (code !== 0) throw new Error(`échec (code ${code}) : ${libelle}`);
}

// ── Plan ──
const etat = lireEtat();
const prep = etapesPreparation(etat);
const registre = lireRegistre(dossierRegistre);
const dejaFait = !force && completCeJour(registre);
const sha = git(["rev-parse", "--short", "origin/main"], racine).out;

if (dryRun) {
  const dossierEnv = etat.worktreeExiste ? dossierWorktree : racine;
  const url = urlBase(dossierEnv);
  console.log(`Vérification de nuit (--dry-run : rien n'est modifié ni lancé)`);
  console.log(`  worktree : ${dossierWorktree} (${etat.worktreeExiste ? "existant" : "à créer"})`);
  console.log(`  journal  : ${fichierLog}`);
  console.log(`  registre : ${dossierRegistre} — vérification complète déjà faite aujourd'hui : ${completCeJour(registre) ? "oui" : "non"}`);
  if (dejaFait) console.log("• rien à lancer : une vérification complète a déjà eu lieu ce jour (--force pour passer outre)");
  console.log("• git fetch origin main");
  console.log(`• ${prep.creer ? "git worktree add --detach" : "git checkout --force --detach"} origin/main (actuellement ${sha || "inconnu"}), git clean -fd, verrou du worktree`);
  console.log("• copie des fichiers locaux manquants (.worktreeinclude : .env, base SQLite…)");
  console.log(`• garde : DATABASE_URL doit commencer par « file: » (lu dans ${dossierEnv}) — ${estBaseLocale(url) ? `OK (${url})` : `REFUSÉ (« ${url || "absente"} »)`}`);
  console.log(`• ${prep.installer ? "npm ci --prefer-offline --no-audit --no-fund" : "npm ci : inutile (package-lock.json inchangé)"}`);
  console.log(`• ${prep.setup ? "commandes de .claude/worktree-setup (client Prisma, miniatures, guide de prix)" : "worktree-setup : déjà fait"}`);
  console.log("• node scripts/verify.mjs --nuit (vérification complète : typecheck, lint, Vitest, tous les e2e sur 4 appareils ; attend le banc)");
  process.exit(estBaseLocale(url) ? 0 : 1);
}

async function verifier() {
  if (dejaFait) {
    journal("✓ une vérification complète a déjà eu lieu ce jour : rien à faire (--force pour passer outre)");
    return;
  }
  await commande("git fetch origin main", "git fetch origin main", racine);
  if (prep.creer) {
    git(["worktree", "prune"], racine);
    await commande("création du worktree", `git worktree add --detach "${dossierWorktree}" origin/main`, racine);
  } else {
    await commande("mise à jour du worktree", "git checkout --force --detach origin/main", dossierWorktree);
  }
  // Dossier dédié : tout fichier non suivi non ignoré fausserait l'empreinte du code (arbre git) au registre.
  await commande("nettoyage des fichiers non suivis", "git clean -fd", dossierWorktree);
  const verrou = git(["worktree", "lock", "--reason", "vérification de nuit (ne pas ranger)", dossierWorktree], racine);
  if (!verrou.ok && !/already locked/i.test(verrou.err)) throw new Error(`verrou du worktree : ${verrou.err}`);
  copierFichiersLocaux();

  // Garde avant toute commande qui écrit en base (guide de prix, comptes de test des e2e).
  const url = urlBase(dossierWorktree);
  if (!estBaseLocale(url)) throw new Error(`DATABASE_URL doit commencer par « file: » (valeur lue : « ${url ? url.replace(/\/\/.*@/, "//***@") : "absente"} ») : base distante refusée`);

  const apres = lireEtat();
  const aFaire = etapesPreparation(apres);
  if (aFaire.installer) {
    await commande("npm ci", "npm ci --prefer-offline --no-audit --no-fund", dossierWorktree);
    writeFileSync(path.join(apres.gitDir, "verif-nuit-lock"), createHash("sha256").update(readFileSync(path.join(dossierWorktree, "package-lock.json"))).digest("hex"));
  }
  if (aFaire.setup) {
    for (const brut of readFileSync(path.join(dossierWorktree, ".claude", "worktree-setup"), "utf8").split(/\r?\n/)) {
      const ligne = brut.replace(/#.*/, "").trim();
      if (ligne) await commande(ligne, ligne, dossierWorktree, { DATABASE_URL: url });
    }
    writeFileSync(path.join(apres.gitDir, "verif-nuit-setup"), new Date().toISOString());
  }

  // DATABASE_URL explicite : la valeur vérifiée par la garde est celle que la vérification utilise.
  await commande("vérification complète", "node scripts/verify.mjs --nuit", dossierWorktree, { DATABASE_URL: url });
  journal("✓ vérification de nuit réussie : les vérifications du jour seront ciblées");
}

journal(`── Vérification de nuit — origin/main ${sha} ──`);
try {
  await verifier();
} catch (erreur) {
  journal(`✗ ${erreur instanceof Error ? erreur.message : String(erreur)}`);
  process.exitCode = 1;
} finally {
  flux?.end();
}
