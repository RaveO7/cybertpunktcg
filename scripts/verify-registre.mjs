// Mémoire des vérifications, commune à toutes les copies de travail du dépôt (<git-common-dir>/claude-verify) :
// - registre.json : empreintes (arbres git) qui ont réussi un niveau (« rapide » ou « train », avec les appareils
//   des e2e joués ; une entrée sans liste date d'avant la distinction : quatre appareils) ;
// - instables.json : tests passés seulement à la relance pendant une vérification train ;
// - dernier-echec.json : tests en échec de la dernière vérification train (attribution au wagon fautif).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { couvreTousAppareils } from "./appareils-e2e.mjs";

const MAX_ENTREES = 500;

function lireJson(fichier, defaut) {
  if (!existsSync(fichier)) return defaut;
  try {
    return JSON.parse(readFileSync(fichier, "utf8"));
  } catch {
    // Fichier abîmé (coupure pendant l'écriture) : repartir de zéro ne fait que relancer une vérification.
    return defaut;
  }
}

/** Écriture atomique : un lecteur ne voit jamais un fichier à moitié écrit. */
function ecrireJson(fichier, valeur) {
  mkdirSync(path.dirname(fichier), { recursive: true });
  const temporaire = `${fichier}.${process.pid}.tmp`;
  writeFileSync(temporaire, JSON.stringify(valeur, null, 2));
  renameSync(temporaire, fichier);
}

// ── Registre des réussites ──

export const lireRegistre = (dossier) => lireJson(path.join(dossier, "registre.json"), {});

/**
 * Une réussite train vaut aussi pour le niveau rapide. `tousAppareils` : au niveau train, exige que les e2e aient
 * été joués sur les quatre appareils (une réussite sur deux appareils ne suffit pas à une vérification complète de nuit).
 */
export function aReussi(registre, arbre, niveau, { tousAppareils = false } = {}) {
  const entree = registre[arbre];
  if (!entree) return false;
  if (niveau === "rapide") return Boolean(entree.rapide || entree.train);
  return Boolean(entree.train) && (!tousAppareils || couvreTousAppareils(entree.appareils));
}

/**
 * `mode` (train seulement) : « complet » ou « cible » (revérification d'une différence). `appareils` (train
 * seulement) : appareils des e2e joués ; s'ajoutent à ceux déjà notés pour ce code.
 */
export function noterReussite(dossier, arbre, niveau, { mode, commit, appareils } = {}) {
  const registre = lireRegistre(dossier);
  const maintenant = new Date().toISOString();
  const joues = appareils ? [...new Set([...(registre[arbre]?.appareils ?? []), ...appareils])] : undefined;
  registre[arbre] = {
    ...registre[arbre],
    [niveau]: maintenant,
    ...(mode ? { mode } : {}),
    ...(commit ? { commit } : {}),
    ...(joues ? { appareils: joues } : {}),
  };
  const date = (e) => e.train ?? e.rapide ?? "";
  const gardees = Object.entries(registre).sort(([, a], [, b]) => date(b).localeCompare(date(a))).slice(0, MAX_ENTREES);
  ecrireJson(path.join(dossier, "registre.json"), Object.fromEntries(gardees));
}

/** Arbres vérifiés au niveau train, du plus récent au plus ancien : bases possibles d'une revérification ciblée. */
export function basesTrain(registre, limite = 50) {
  return Object.entries(registre)
    .filter(([, e]) => e.train)
    .sort(([, a], [, b]) => b.train.localeCompare(a.train))
    .slice(0, limite)
    .map(([arbre]) => arbre);
}

/** Une vérification train complète a-t-elle eu lieu ce jour (date locale) ? */
export function completCeJour(registre, maintenant = new Date()) {
  const jour = maintenant.toLocaleDateString("sv-SE");
  return Object.values(registre).some((e) => e.mode === "complet" && e.train && new Date(e.train).toLocaleDateString("sv-SE") === jour);
}

// ── Tests instables ──

export const lireInstables = (dossier) => lireJson(path.join(dossier, "instables.json"), []);

export function noterInstables(dossier, tests) {
  if (tests.length === 0) return lireInstables(dossier);
  const liste = lireInstables(dossier);
  const maintenant = new Date().toISOString();
  for (const { test, fichier } of tests) {
    const connu = liste.find((e) => e.test === test && e.fichier === fichier);
    if (connu) Object.assign(connu, { occurrences: connu.occurrences + 1, dernier: maintenant });
    else liste.push({ test, fichier, occurrences: 1, dernier: maintenant });
  }
  ecrireJson(path.join(dossier, "instables.json"), liste);
  return liste;
}

/** Retire un test corrigé (nom exact ou fragment du nom) ; renvoie le nombre retiré. */
export function retirerInstable(dossier, fragment) {
  const liste = lireInstables(dossier);
  const gardes = liste.filter((e) => !e.test.includes(fragment));
  ecrireJson(path.join(dossier, "instables.json"), gardes);
  return liste.length - gardes.length;
}

// ── Échecs de la dernière vérification train ──

export const lireDernierEchec = (dossier) => lireJson(path.join(dossier, "dernier-echec.json"), null);
export const noterDernierEchec = (dossier, echec) => ecrireJson(path.join(dossier, "dernier-echec.json"), echec);
