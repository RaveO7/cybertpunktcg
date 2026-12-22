// Appareils joués par les e2e d'une vérification train. Partagé par verify (choix, affichage, registre) et par
// playwright.config.ts (projets réellement déclarés : un projet « -serie » dépend des autres, donc un projet
// non voulu serait tiré par ses dépendances).

/** Les quatre projets Playwright, dans l'ordre de la config. */
export const TOUS_APPAREILS = ["iphone", "pixel", "desktop-chrome", "desktop-safari"];
/** Livraisons ordinaires : un ordinateur et un téléphone suffisent. */
export const APPAREILS_COURANTS = ["desktop-chrome", "pixel"];

/**
 * Appareils d'une vérification : les deux courants, ou les quatre pour une vérification explicitement complète
 * (`--tous-appareils`, ou `--complet` forcé à la main). Un mode « complet » choisi tout seul par un train reste à deux.
 * @param {{ tousAppareils?: boolean, forcerComplet?: boolean }} options
 */
export function choisirAppareils({ tousAppareils = false, forcerComplet = false } = {}) {
  return tousAppareils || forcerComplet ? [...TOUS_APPAREILS] : [...APPAREILS_COURANTS];
}

/** Liste lue dans E2E_APPAREILS (noms séparés par des virgules), dans l'ordre de la config ; absente ou vide : les quatre. */
export function appareilsDepuisEnv(valeur) {
  const voulus = (valeur ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (voulus.length === 0) return [...TOUS_APPAREILS];
  const inconnus = voulus.filter((nom) => !TOUS_APPAREILS.includes(nom));
  if (inconnus.length) throw new Error(`E2E_APPAREILS : appareil inconnu (${inconnus.join(", ")}) ; attendus : ${TOUS_APPAREILS.join(", ")}`);
  return TOUS_APPAREILS.filter((nom) => voulus.includes(nom));
}

/** Une vérification jouée sur ces appareils couvre-t-elle les quatre ? Sans liste (registre ancien) : oui, c'était la règle. */
export const couvreTousAppareils = (appareils) => !appareils || TOUS_APPAREILS.every((nom) => appareils.includes(nom));
