/**
 * Onglet de navigation qui contient la page : correspondance exacte ou sous-page (« /decks/meta » → « /decks »).
 * Le plus long préfixe gagne (« /classeur/x/cartes » plutôt que « /classeur/x ») ; l'accueil « / » seulement exact.
 */
export function activeNavMatch(pathname: string, matches: readonly string[]): string | null {
  let best: string | null = null;
  for (const match of matches) {
    const contains = pathname === match || (match !== "/" && pathname.startsWith(`${match}/`));
    if (contains && (best === null || match.length > best.length)) best = match;
  }
  return best;
}
