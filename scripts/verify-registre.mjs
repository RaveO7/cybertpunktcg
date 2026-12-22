// Mémoire des vérifications, commune à toutes les copies de travail du dépôt (<git-common-dir>/claude-verify) :
// - registre.json : empreintes (arbres git) qui ont réussi un niveau (« rapide » ou « e2e », avec les appareils
//   des e2e joués ; une entrée sans liste date d'avant la distinction : quatre appareils) ;
// - instables.json : tests passés seulement à la relance pendant une vérification e2e.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { couvreTousAppareils } from "./appareils-e2e.mjs";

const MAX_ENTREES = 500;

export function lireJson(fichier, defaut) {
  if (!existsSync(fichier)) return defaut;
  try {
    return JSON.parse(readFileSync(fichier, "utf8"));
  } catch {
    // Fichier abîmé (coupure pendant l'écriture) : repartir de zéro ne fait que relancer une vérification.
    return defaut;
  }
}

/** Écriture atomique : un lecteur ne voit jamais un fichier à moitié écrit. */
export function ecrireJson(fichier, valeur) {
  mkdirSync(path.dirname(fichier), { recursive: true });
  const temporaire = `${fichier}.${process.pid}.tmp`;
  writeFileSync(temporaire, JSON.stringify(valeur, null, 2));
  renameSync(temporaire, fichier);
}

// ── Registre des réussites ──

export const lireRegistre = (dossier) => lireJson(path.join(dossier, "registre.json"), {});

/**
 * Une réussite e2e vaut aussi pour le niveau rapide. `tousAppareils` : au niveau e2e, exige que les e2e aient
 * été joués sur les quatre appareils (une réussite sur deux appareils ne suffit pas à une vérification complète de nuit).
 */
export function aReussi(registre, arbre, niveau, { tousAppareils = false } = {}) {
  const entree = registre[arbre];
  if (!entree) return false;
  if (niveau === "rapide") return Boolean(entree.rapide || entree.e2e);
  return Boolean(entree.e2e) && (!tousAppareils || couvreTousAppareils(entree.appareils));
}

/**
 * `mode` (e2e seulement) : « complet » ou « cible » (revérification d'une différence). `appareils` (e2e
 * seulement) : appareils des e2e joués ; s'ajoutent à ceux déjà notés pour ce code.
 */
export function noterReussite(dossier, arbre, niveau, { mode, appareils } = {}) {
  const registre = lireRegistre(dossier);
  const maintenant = new Date().toISOString();
  const joues = appareils ? [...new Set([...(registre[arbre]?.appareils ?? []), ...appareils])] : undefined;
  registre[arbre] = {
    ...registre[arbre],
    [niveau]: maintenant,
    ...(mode ? { mode } : {}),
    ...(joues ? { appareils: joues } : {}),
  };
  const date = (e) => e.e2e ?? e.rapide ?? "";
  const gardees = Object.entries(registre).sort(([, a], [, b]) => date(b).localeCompare(date(a))).slice(0, MAX_ENTREES);
  ecrireJson(path.join(dossier, "registre.json"), Object.fromEntries(gardees));
}

/** Arbres vérifiés au niveau e2e, du plus récent au plus ancien : bases possibles d'une revérification ciblée. */
export function basesE2e(registre, limite = 50) {
  return Object.entries(registre)
    .filter(([, e]) => e.e2e)
    .sort(([, a], [, b]) => b.e2e.localeCompare(a.e2e))
    .slice(0, limite)
    .map(([arbre]) => arbre);
}

/** Une vérification e2e complète a-t-elle eu lieu ce jour (date locale) ? Sert à la vérification de nuit. */
export function completCeJour(registre, maintenant = new Date()) {
  const jour = maintenant.toLocaleDateString("sv-SE");
  return Object.values(registre).some((e) => e.mode === "complet" && e.e2e && new Date(e.e2e).toLocaleDateString("sv-SE") === jour);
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
