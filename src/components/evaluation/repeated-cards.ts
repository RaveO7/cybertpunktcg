type PicturedCard = { id: string; photoId: string; source: string; printing: { id: string } };

/**
 * Carte montrée plusieurs fois → celle qui compte. Un vendeur photographie le lot entier, puis les cartes de près :
 * seule compte la photo où une carte apparaît le plus (la première, à égalité). Deux exemplaires côte à côte sur une
 * photo restent donc deux. Chaque annonce (`source`) est à part : la même carte dans deux annonces compte deux fois.
 */
export function repeatedCards(cards: PicturedCard[]): Map<string, string> {
  // Pas de Map.groupBy : absent des navigateurs antérieurs à 2024.
  const groups = new Map<string, Map<string, string[]>>();
  for (const { id, photoId, source, printing } of cards) {
    const key = `${source}|${printing.id}`;
    const photos = groups.get(key) ?? new Map<string, string[]>();
    photos.set(photoId, [...(photos.get(photoId) ?? []), id]);
    groups.set(key, photos);
  }
  const repeats = new Map<string, string>();
  for (const photos of groups.values()) {
    const kept = [...photos.values()].reduce((most, ids) => (ids.length > most.length ? ids : most));
    for (const ids of photos.values()) if (ids !== kept) ids.forEach((id, i) => repeats.set(id, kept[i]));
  }
  return repeats;
}
