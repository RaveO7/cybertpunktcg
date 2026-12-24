/**
 * HTML de l'annonce ouverte ; null s'il ne peut pas être relu. Exécutée dans l'onglet : elle ne peut rien utiliser
 * d'extérieur à elle-même.
 */
export async function readPage(): Promise<string | null> {
  const [navigation] = performance.getEntriesByType("navigation");
  if (navigation && new URL(navigation.name).pathname === location.pathname) return document.documentElement.outerHTML;
  // Annonce ouverte depuis une autre page du site, sans rechargement : les données inscrites dans la page sont
  // encore celles de la première. Page redemandée avec la session du membre, comme s'il la rechargeait.
  const response = await fetch(location.href);
  return response.ok ? response.text() : null;
}
