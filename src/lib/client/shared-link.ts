/**
 * Lien partagé depuis une autre application (« Partager » d'Android, `share_target` du manifeste) ; null sans partage.
 * Retiré de l'adresse : recharger la page ne relance pas l'annonce.
 */
export function takeSharedLink(): string | null {
  const params = new URLSearchParams(window.location.search);
  // Android met le lien dans `text`, souvent au milieu d'une phrase ; `url` n'est rempli que par certaines applications.
  const shared = params.get("url") || params.get("text");
  if (shared) window.history.replaceState(window.history.state, "", window.location.pathname);
  return shared;
}
