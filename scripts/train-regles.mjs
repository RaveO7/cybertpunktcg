// Règles du train de livraison, sans effet de bord (testées dans tests/unit/train-regles.test.ts) ; le script
// scripts/train.mjs les applique à l'état partagé.
import path from "node:path";
import { selectionnerSpecs } from "./selection-tests.mjs";

export const ETATS_TERMINAUX = new Set(["termine", "echec", "annule"]);

/**
 * Rôle d'une session qui veut livrer : `conducteur` d'un nouveau train (aucun en cours), `reprise` d'un train dont
 * le conducteur a disparu, ou `passager` (un train est conduit par une session vivante : s'arrêter).
 */
export function role({ trains, estVivant, pidCourant }) {
  const enCours = trains.find((t) => !ETATS_TERMINAUX.has(t.etat));
  if (!enCours) return { role: "conducteur", train: null };
  const pid = enCours.conducteur?.pid;
  // La session qui conduit déjà ce train le continue (relance de /livrer).
  if (pid != null && pid === pidCourant) return { role: "conducteur", train: enCours };
  // Session du conducteur introuvable au départ (pid inconnu) : on la suppose vivante, la reprise se demande à la main.
  if (pid == null || estVivant(pid)) return { role: "passager", train: enCours };
  return { role: "reprise", train: enCours };
}

/** Tâches de la file à embarquer : prêtes, dont la tête n'a pas bougé depuis « pret ». */
export function aEmbarquer(file, teteDe) {
  const embarquees = [];
  const ignorees = [];
  for (const entree of file) {
    if (entree.statut === "de-cote") ignorees.push({ branche: entree.branche, raison: "mise de côté : à corriger puis « pret »" });
    else if (teteDe(entree.branche) !== entree.sha) ignorees.push({ branche: entree.branche, raison: "modifiée depuis « pret » : refaire « pret »" });
    else embarquees.push(entree);
  }
  return { embarquees, ignorees };
}

/** Fichiers source qu'un fichier de test importe (chemins relatifs résolus, extension retirée). */
export function importsRelatifs(fichierTest, contenu) {
  const dossier = path.posix.dirname(fichierTest);
  const imports = [...contenu.matchAll(/from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1] ?? m[2]);
  return imports
    .map((spec) => (spec.startsWith("@/") ? `src/${spec.slice(2)}` : spec.startsWith(".") ? path.posix.normalize(path.posix.join(dossier, spec)) : null))
    .filter(Boolean)
    .map((chemin) => chemin.replace(/\.(c|m)?(t|j)sx?$/, ""));
}

/**
 * Attribue chaque test en échec aux wagons qui le sélectionnent :
 * - e2e : la spec est choisie par les fichiers du wagon (même règle que la vérification) ;
 * - Vitest : le wagon modifie le fichier de test ou un fichier qu'il importe.
 * Un seul candidat → fautif sans rejeu ; plusieurs ou aucun → ambigu (rejeu sur les candidats, ou sur tous).
 * @param {{ echecs: { e2e: { spec: string, test: string, appareil?: string }[], vitest: { fichier: string, test: string }[] },
 *   wagons: { branche: string, fichiers: string[] }[], specsConnues: string[], importsDe: (fichierTest: string) => string[] }} donnees
 */
export function attribuer({ echecs, wagons, specsConnues, importsDe }) {
  const fautifs = new Map();
  const ambigus = [];
  const sansExt = (f) => f.replace(/\.(c|m)?(t|j)sx?$/, "");
  const noter = (branche, echec) => fautifs.set(branche, [...(fautifs.get(branche) ?? []), echec]);
  const classer = (echec, candidats) => {
    if (candidats.length === 1) noter(candidats[0], echec);
    else ambigus.push({ echec, candidats: candidats.length ? candidats : wagons.map((w) => w.branche) });
  };
  for (const echec of echecs.e2e) {
    const candidats = wagons.filter((w) => selectionnerSpecs(w.fichiers, specsConnues).includes(echec.spec)).map((w) => w.branche);
    classer({ type: "e2e", ...echec, cle: `${echec.spec}.spec.ts` }, candidats);
  }
  for (const echec of echecs.vitest) {
    const imports = new Set(importsDe(echec.fichier));
    const candidats = wagons
      .filter((w) => w.fichiers.some((f) => f === echec.fichier || imports.has(sansExt(f))))
      .map((w) => w.branche);
    classer({ type: "vitest", ...echec, cle: echec.fichier }, candidats);
  }
  return { fautifs, ambigus };
}
