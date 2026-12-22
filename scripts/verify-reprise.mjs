// Reprise d'une vérification interrompue : résultat de chaque étape réussie (et de chaque couple spec × appareil e2e)
// pour un arbre git donné, dans <git-common-dir>/claude-verify/reprise.json, commun à tous les dossiers.
//
// Une entrée ne sert que si son empreinte (arbre git, lockfile, étape et commande) est identique et si elle a moins de
// 24 h. Rien ici ne marque un code « vérifié » : seul le registre (verify-registre.mjs) le fait, à la fin d'une
// vérification dont toutes les étapes ont réellement réussi.
import { createHash } from "node:crypto";
import path from "node:path";
import { ecrireJson, lireJson } from "./verify-registre.mjs";

export const VALIDITE_MS = 24 * 60 * 60 * 1000;
const MAX_ARBRES = 20;
const estSerie = (projet) => projet.endsWith("-serie");

const hash = (valeur) => createHash("sha256").update(JSON.stringify(valeur)).digest("hex").slice(0, 16);
const vide = () => ({ etapes: {}, cellules: {} });
const frais = (date, maintenant) => maintenant - new Date(date).getTime() < VALIDITE_MS;

// ── Empreintes ──

/** Ce qui conditionne une étape : le code (arbre), les dépendances (lockfile), l'étape et sa commande exacte. */
export const empreinteEtape = ({ arbre, lockfile, nom, commande }) => hash({ arbre, lockfile, nom, commande });

/** Ce qui conditionne un couple spec × appareil : le code, les dépendances, et le fait d'être un e2e de verify. */
export const empreinteE2e = ({ arbre, lockfile }) => hash({ arbre, lockfile, e2e: true });

// ── Étapes (typecheck, lint, vitest…) ──

/** Date de la réussite si elle compte encore (même empreinte, moins de 24 h), sinon null. */
export function etapeReussie(etat, arbre, nom, empreinte, maintenant = Date.now()) {
  const entree = etat[arbre]?.etapes[nom];
  return entree && entree.empreinte === empreinte && frais(entree.date, maintenant) ? entree.date : null;
}

export function avecEtape(etat, arbre, nom, empreinte, date = new Date().toISOString()) {
  const courant = etat[arbre] ?? vide();
  return { ...etat, [arbre]: { ...courant, etapes: { ...courant.etapes, [nom]: { empreinte, date } } } };
}

// ── e2e : un couple spec × appareil par entrée ──

export const cleCellule = (spec, projet) => `${spec}@${projet}`;

/**
 * Enregistre ce que Playwright va lancer : `totaux` donne, pour chaque couple demandé, son nombre de tests (0 si le
 * couple n'en a aucun). Un couple rejoué repart de zéro : s'il échoue cette fois, il ne reste pas « réussi ».
 */
export function avecPlan(etat, arbre, totaux, empreinte, maintenant = Date.now()) {
  const courant = etat[arbre] ?? vide();
  const cellules = { ...courant.cellules };
  for (const [cle, total] of Object.entries(totaux)) cellules[cle] = { empreinte, total, passes: 0, date: new Date(maintenant).toISOString() };
  return { ...etat, [arbre]: { ...courant, cellules } };
}

/** Un test du couple a réussi (à son dernier essai). */
export function avecPasse(etat, arbre, cle, maintenant = Date.now()) {
  const cellule = etat[arbre]?.cellules[cle];
  if (!cellule) return etat;
  const cellules = { ...etat[arbre].cellules, [cle]: { ...cellule, passes: cellule.passes + 1, date: new Date(maintenant).toISOString() } };
  return { ...etat, [arbre]: { ...etat[arbre], cellules } };
}

/** Couple terminé : planifié avec ce même code, tous ses tests réussis, résultat encore frais. */
export const celluleTerminee = (cellule, empreinte, maintenant = Date.now()) =>
  Boolean(cellule) && cellule.empreinte === empreinte && cellule.passes >= cellule.total && frais(cellule.date, maintenant);

/** Couples (spec × projet) à rejouer, parmi ceux demandés : inconnus, incomplets, périmés ou d'empreinte différente. */
export function cellulesARejouer(etat, arbre, specs, projets, empreinte, maintenant = Date.now()) {
  const connues = etat[arbre]?.cellules ?? {};
  const restantes = [];
  for (const projet of projets) {
    for (const spec of specs) {
      if (!celluleTerminee(connues[cleCellule(spec, projet)], empreinte, maintenant)) restantes.push({ spec, projet });
    }
  }
  return restantes;
}

/**
 * Lancements Playwright qui rejouent `restantes` (`projets` : les appareils choisis et leurs « -serie », dans l'ordre de la config). Rien de réussi → un seul lancement, comme sans reprise (les projets
 * « -serie » dépendent des projets parallèles et s'enchaînent). Sinon : un lancement des appareils parallèles restants,
 * puis un lancement par appareil « -serie » restant, chacun `sansDependances`, dans l'ordre : les tests @serie touchent
 * un état partagé et ne tournent jamais en même temps. Un lancement rejoue l'union des specs restantes de ses projets.
 * @returns {{ projets: string[], specs: string[], sansDependances: boolean }[]}
 */
export function lancementsE2e(restantes, specs, projets) {
  if (restantes.length === 0) return [];
  if (restantes.length === specs.length * projets.length) return [{ projets, specs, sansDependances: false }];
  const specsDe = (liste) => specs.filter((s) => restantes.some((r) => r.spec === s && liste.includes(r.projet)));
  const lancements = [];
  const aRejouer = (p) => restantes.some((r) => r.projet === p);
  const paralleles = projets.filter((p) => !estSerie(p) && aRejouer(p));
  if (paralleles.length) lancements.push({ projets: paralleles, specs: specsDe(paralleles), sansDependances: true });
  for (const projet of projets.filter((p) => estSerie(p) && aRejouer(p))) {
    lancements.push({ projets: [projet], specs: specsDe([projet]), sansDependances: true });
  }
  return lancements;
}

// ── Entretien et lecture ──

/** Oublie les arbres sans aucune entrée fraîche, et ne garde que les plus récents. */
export function purger(etat, maintenant = Date.now()) {
  const dateArbre = (e) => Math.max(0, ...[...Object.values(e.etapes), ...Object.values(e.cellules)].map((x) => new Date(x.date).getTime()));
  return Object.fromEntries(
    Object.entries(etat)
      .filter(([, e]) => maintenant - dateArbre(e) < VALIDITE_MS)
      .sort(([, a], [, b]) => dateArbre(b) - dateArbre(a))
      .slice(0, MAX_ARBRES),
  );
}

export const sansArbre = (etat, arbre) => Object.fromEntries(Object.entries(etat).filter(([cle]) => cle !== arbre));

export const heure = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

export const messageSaut = (nom, date) => `✓ ${nom} déjà réussi à ${heure(date)}, sauté`;

export const lireReprise = (dossier) => lireJson(path.join(dossier, "reprise.json"), {});

/** Lecture-modification-écriture atomique : plusieurs processus (verify, reporter e2e) écrivent ce fichier tour à tour. */
export function modifierReprise(dossier, transformation) {
  ecrireJson(path.join(dossier, "reprise.json"), purger(transformation(lireReprise(dossier))));
}
