// Caches du typecheck (tsbuildinfo) et du lint (cache ESLint), partagés entre toutes les copies de travail :
// copie commune dans <git-common-dir>/claude-verify, copie de travail dans .next/ (chemins relatifs identiques
// d'un dossier à l'autre, ce qui rend le tsbuildinfo réutilisable). Restauré avant l'étape, sauvé après sa réussite.
// Clé = lockfile + tsconfig : une dépendance ou une option de compilation différente repart de zéro.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

/** Clé de cache : empreinte courte des contenus qui invalident un cache (lockfile, tsconfig). */
export function cleCache(contenus) {
  const hash = createHash("sha1");
  for (const contenu of contenus) hash.update(contenu).update("\0");
  return hash.digest("hex").slice(0, 12);
}

const lire = (racine, fichier) => (existsSync(path.join(racine, fichier)) ? readFileSync(path.join(racine, fichier), "utf8") : "");

/**
 * Emplacements des deux caches : `commun` (partagé, dans le dossier de vérification) et `local` (dans la copie de travail).
 * @returns {{ tsc: { commun: string, local: string }, eslint: { commun: string, local: string } }}
 */
export function emplacementsCache(racine, dossierVerif) {
  const cle = cleCache([lire(racine, "package-lock.json"), lire(racine, "tsconfig.json")]);
  const local = path.join(racine, ".next");
  return {
    tsc: { commun: path.join(dossierVerif, `tsc-${cle}.tsbuildinfo`), local: path.join(local, "verify-tsc.tsbuildinfo") },
    eslint: { commun: path.join(dossierVerif, `eslint-${cle}.cache`), local: path.join(local, "verify-eslint.cache") },
  };
}

/** Commande de typecheck (après `next typegen`), incrémentale. */
export const commandeTypecheck = (cache) => `npx next typegen && npx tsc --noEmit --incremental --tsBuildInfoFile "${cache.tsc.local}"`;

/** Options ESLint : cache par contenu (les copies de travail n'ont pas les mêmes dates de modification). */
export const optionsCacheLint = (cache) => `--cache --cache-strategy content --cache-location "${cache.eslint.local}"`;

/** Copie commune → copie de travail, si elle existe. */
export function restaurer({ commun, local }) {
  if (!existsSync(commun)) return false;
  mkdirSync(path.dirname(local), { recursive: true });
  copyFileSync(commun, local);
  return true;
}

/** Copie de travail → copie commune, de façon atomique (un autre dossier peut lire en même temps). */
export function sauver({ commun, local }) {
  if (!existsSync(local)) return false;
  mkdirSync(path.dirname(commun), { recursive: true });
  const temporaire = `${commun}.${process.pid}.tmp`;
  copyFileSync(local, temporaire);
  renameSync(temporaire, commun);
  return true;
}

/** Supprime les caches communs d'une autre clé (ancien lockfile ou tsconfig). */
export function purgerAnciens(dossierVerif, emplacements) {
  if (!existsSync(dossierVerif)) return;
  const gardes = new Set([path.basename(emplacements.tsc.commun), path.basename(emplacements.eslint.commun)]);
  for (const nom of readdirSync(dossierVerif)) {
    if (/^(tsc-.*\.tsbuildinfo|eslint-.*\.cache)$/.test(nom) && !gardes.has(nom)) rmSync(path.join(dossierVerif, nom), { force: true });
  }
}
