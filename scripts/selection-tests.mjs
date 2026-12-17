// Correspondance fichiers modifiés → tests à lancer. Partagée par la vérification (scripts/verify.mjs) et par
// l'attribution d'un échec à un wagon du train : les deux doivent utiliser exactement la même règle.
import path from "node:path";

export const CODE = /\.(c|m)?(t|j)sx?$/;
// Dépendances, build, tests, schéma : un changement ici impose la vérification complète.
export const CONFIG = /^(package\.json|package-lock\.json|tsconfig\.json|eslint\.config\.\w+|vitest\.config\.\w+|next\.config\.\w+|playwright\.config\.ts|prisma\/)/;
const SPEC = /^tests\/e2e\/[^/]+\.spec\.ts$/;

// Mots d'un chemin modifié → spec concernée (en plus du nom de la spec elle-même, ex. « decks », « session »).
const ALIASES = [
  [/investissement|investment/i, ["investment", "investment-performance"]],
  [/\bdecks?\b|deck/i, ["decks"]],
  [/collection/i, ["collection", "offline-sync"]],
  [/offline|service-worker|\/sw\.|\bsw\b/i, ["offline-sync", "offline"]],
  [/session|auth|connexion|RequireUser|login/i, ["session", "layout-shift"]],
  [/tutori|how-?to-?play|comment-jouer|CoachCallout/i, ["tutorial"]],
  [/theme/i, ["theme"]],
  [/push|souhaits|wishlist/i, ["push"]],
  [/loading|skeleton|Suspense/i, ["loading-states"]],
  [/keyboard|BottomNav|TabBar/i, ["keyboard"]],
];
// Fichiers qui touchent toutes les pages : balayage complet + mise en page + thème.
const WIDE = /^(src\/app\/globals\.css|src\/app\/\[locale\]\/layout\.tsx|src\/components\/(AppFrame|Header|Footer)\.tsx|src\/proxy\.ts|src\/i18n\/|messages\/|next\.config\.\w+|playwright\.config\.ts|tests\/e2e\/(fixtures|setup)\/)/;
const UI = /^(src\/app\/(?!api\/)|src\/components\/|src\/i18n\/|messages\/|public\/|src\/lib\/client\/)|\.css$/;

export const specName = (file) => path.basename(file, ".spec.ts");

/** Specs e2e (noms sans « .spec.ts ») concernées par les fichiers modifiés, parmi les specs connues. */
export function selectionnerSpecs(changes, specsConnues) {
  const connues = new Set(specsConnues);
  const choisies = new Set();
  for (const file of changes) if (SPEC.test(file)) choisies.add(specName(file));
  if (changes.some((file) => UI.test(file))) choisies.add("sweep");
  if (changes.some((file) => WIDE.test(file))) ["sweep", "layout-shift", "theme", "a11y"].forEach((name) => choisies.add(name));
  for (const file of changes.filter((f) => f.startsWith("src/"))) {
    for (const spec of connues) if (file.toLowerCase().includes(spec.split("-")[0])) choisies.add(spec);
    for (const [motif, specs] of ALIASES) if (motif.test(file)) specs.forEach((spec) => choisies.add(spec));
  }
  return [...choisies].filter((name) => connues.has(name)).sort();
}

export const touchesConfig = (changes) => changes.some((file) => CONFIG.test(file));

/**
 * Mode d'une vérification train : « cible » (seulement la différence avec la base vérifiée la plus proche) quand
 * cette base existe, que la différence ne touche pas la configuration et qu'une vérification complète a déjà eu
 * lieu ce jour ; sinon « complet » (tout ce qui a changé depuis main, lint et Vitest complets).
 * @param {{ changesDepuisMain: string[], base: { arbre: string, changes: string[] } | null, completCeJour: boolean, forcerComplet?: boolean }} options
 */
export function choisirMode({ changesDepuisMain, base, completCeJour, forcerComplet = false }) {
  if (forcerComplet) return { mode: "complet", fichiers: changesDepuisMain, raison: "demandé" };
  if (!base) return { mode: "complet", fichiers: changesDepuisMain, raison: "aucune base vérifiée" };
  if (!completCeJour) return { mode: "complet", fichiers: changesDepuisMain, raison: "première vérification complète du jour" };
  if (touchesConfig(base.changes)) return { mode: "complet", fichiers: changesDepuisMain, raison: "configuration modifiée" };
  return { mode: "cible", fichiers: base.changes, raison: `différence de ${base.changes.length} fichier(s) avec ${base.arbre.slice(0, 8)}` };
}
