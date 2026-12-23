type PicturedCard = { id: string; photoId: string; printing: { id: string } };

/**
 * Cartes en trop quand un vendeur montre les mêmes sur plusieurs photos : seule compte la photo où une carte
 * apparaît le plus. Deux exemplaires côte à côte sur une photo restent donc deux.
 */
export function repeatedCards(cards: PicturedCard[]): string[] {
  // Pas de Map.groupBy : absent des navigateurs antérieurs à 2024.
  const countOn = (photoId: string, printingId: string) =>
    cards.filter((card) => card.photoId === photoId && card.printing.id === printingId).length;
  const kept = new Map<string, { photoId: string; count: number }>();
  for (const { photoId, printing } of cards) {
    const count = countOn(photoId, printing.id);
    if (count > (kept.get(printing.id)?.count ?? 0)) kept.set(printing.id, { photoId, count });
  }
  return cards.filter(({ photoId, printing }) => kept.get(printing.id)?.photoId !== photoId).map(({ id }) => id);
}
