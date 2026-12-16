// Échecs vitest dus uniquement à la charge de la machine (« Test timed out ») : fichiers à relancer une fois.
// Un seul autre type d'échec (assertion, suite qui ne charge pas) et rien n'est relancé : un vrai échec reste un échec.

/**
 * Fichiers de test en échec si toutes les erreurs de la sortie vitest sont des délais dépassés ; sinon liste vide.
 * Chaque échec est un bloc « FAIL  |projet| fichier > test » suivi de sa première ligne d'erreur.
 */
export function fichiersEnDelaiDepasse(sortie) {
  const blocs = sortie.split(/^ ?FAIL /m).slice(1);
  if (blocs.length === 0) return [];
  const fichiers = new Set();
  for (const bloc of blocs) {
    const [entete, erreur = ""] = bloc.split("\n");
    if (!/^Error: Test timed out/.test(erreur.trim())) return [];
    const fichier = /(\S+\.test\.ts)/.exec(entete);
    if (!fichier) return [];
    fichiers.add(fichier[1]);
  }
  return [...fichiers];
}
