// Après `next build` (cf. specs/site/error-tracking) : avec un jeton Sentry, inscrit un identifiant dans chaque
// fichier JavaScript du navigateur et envoie ses source maps à Sentry (piles d'erreurs lisibles) ; dans tous les
// cas, supprime les source maps du build pour que le site ne les serve jamais.
// Usage : node scripts/sentry-sourcemaps.mjs (lit SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT, SENTRY_URL).
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

const staticDir = path.join(process.env.NEXT_DIST_DIR || ".next", "static");

function sentry(...args) {
  return spawnSync("npx", ["sentry", ...args], { stdio: "inherit", shell: true }).status === 0;
}

function removeSourceMaps(dir) {
  let removed = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && entry.name.endsWith(".map")) {
      rmSync(path.join(entry.parentPath, entry.name));
      removed += 1;
    }
  }
  return removed;
}

if (!existsSync(staticDir)) throw new Error(`${staticDir} introuvable : lancer après next build`);

if (process.env.SENTRY_AUTH_TOKEN) {
  const release = process.env.VERCEL_GIT_COMMIT_SHA || "dev";
  const target = `${process.env.SENTRY_ORG}/${process.env.SENTRY_PROJECT}`;
  // Fichiers et source maps reliés par l'identifiant inscrit (debug ID) : aucun préfixe d'URL à donner.
  const sent = sentry("sourcemap", "inject", staticDir) && sentry("sourcemap", "upload", target, staticDir, "--release", release);
  // Sentry indisponible ou mal configuré : le site se déploie quand même, seules les piles restent illisibles.
  if (!sent) console.warn("Sentry : envoi des source maps impossible, piles d'erreurs non lisibles pour cette version.");
} else {
  console.info("Sentry : pas de SENTRY_AUTH_TOKEN, source maps non envoyées.");
}
console.info(`Sentry : ${removeSourceMaps(staticDir)} source maps retirées du build.`);
