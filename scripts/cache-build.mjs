// Cache de build Next.js partagé entre les vérifications et entre les worktrees (build de production des e2e).
// Seul le sous-dossier `cache` du distDir est partagé (cache Turbopack, images), jamais le distDir entier.
// Rangé dans <git-common-dir>/claude-build-cache/<clé>/ ; la clé change avec Next, le lockfile, Node ou la plateforme :
// un cache d'une autre clé n'est jamais lu, et le ménage le supprime. Toute erreur est journalisée, jamais fatale.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";

/** Au-delà, le cache est jeté plutôt que resauvegardé (il repart de zéro au build suivant). */
export const TAILLE_MAX_OCTETS = 2 * 1024 ** 3;

/** Clé d'invalidation : tout ce qui rend un cache Turbopack inutilisable ou douteux. */
export function cleCache({ versionNext, lockfile, versionNode, plateforme }) {
  const empreinte = createHash("sha256").update(`${versionNext}\n${versionNode}\n${plateforme}\n${lockfile}`).digest("hex");
  return `next-${versionNext}-${empreinte.slice(0, 12)}`;
}

/** Taille totale (octets) d'un dossier, 0 s'il n'existe pas. */
export function tailleDossier(dossier) {
  if (!existsSync(dossier)) return 0;
  let total = 0;
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = path.join(dossier, entree.name);
    total += entree.isDirectory() ? tailleDossier(chemin) : statSync(chemin).size;
  }
  return total;
}

/** Supprime les dossiers de clés périmées (autre version de Next, lockfile modifié…). */
export function menage(racine, cleCourante) {
  if (!existsSync(racine)) return;
  for (const entree of readdirSync(racine)) {
    if (entree !== cleCourante) rmSync(path.join(racine, entree), { recursive: true, force: true });
  }
}

function cleDuProjet(dossierProjet) {
  const versionNext = JSON.parse(readFileSync(path.join(dossierProjet, "node_modules/next/package.json"), "utf8")).version;
  const lockfile = readFileSync(path.join(dossierProjet, "package-lock.json"), "utf8");
  return cleCache({ versionNext, lockfile, versionNode: process.version, plateforme: `${process.platform}-${process.arch}` });
}

/**
 * Restaure le cache commun dans `<distDir>/cache` avant le build. Retourne un court texte pour le journal.
 * `racineCommune` : dossier commun hors du dépôt ; `dossierProjet` : racine du worktree.
 */
export function restaurerCache({ racineCommune, dossierProjet, distDir }) {
  try {
    const cle = cleDuProjet(dossierProjet);
    menage(racineCommune, cle);
    const source = path.join(racineCommune, cle);
    const cible = path.join(dossierProjet, distDir, "cache");
    if (existsSync(cible)) return "cache de build : celui du dossier est conservé";
    if (!existsSync(source)) return "cache de build : aucun (premier build pour cette version)";
    mkdirSync(path.dirname(cible), { recursive: true });
    cpSync(source, cible, { recursive: true });
    return "cache de build : restauré";
  } catch (error) {
    return `cache de build : restauration impossible, build à froid (${error.message})`;
  }
}

/** Copie `<distDir>/cache` vers le dossier commun après un build réussi (copie temporaire puis renommage). */
export function sauvegarderCache({ racineCommune, dossierProjet, distDir }) {
  try {
    const source = path.join(dossierProjet, distDir, "cache");
    if (!existsSync(source)) return "cache de build : rien à sauvegarder";
    const cle = cleDuProjet(dossierProjet);
    const cible = path.join(racineCommune, cle);
    if (tailleDossier(source) > TAILLE_MAX_OCTETS) {
      rmSync(cible, { recursive: true, force: true });
      return "cache de build : trop gros, non sauvegardé";
    }
    const temporaire = `${cible}.tmp-${process.pid}`;
    rmSync(temporaire, { recursive: true, force: true });
    mkdirSync(racineCommune, { recursive: true });
    cpSync(source, temporaire, { recursive: true });
    rmSync(cible, { recursive: true, force: true });
    renameSync(temporaire, cible);
    return "cache de build : sauvegardé";
  } catch (error) {
    return `cache de build : sauvegarde impossible (${error.message})`;
  }
}
