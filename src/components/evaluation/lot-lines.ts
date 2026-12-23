/** Cartes d'un lot regroupées par impression, pour l'ajout groupé à la collection. */
export function lotLines(cards: { printing: { id: string } }[]): { printingId: string; quantity: number }[] {
  const quantities = new Map<string, number>();
  for (const { printing } of cards) quantities.set(printing.id, (quantities.get(printing.id) ?? 0) + 1);
  return [...quantities].map(([printingId, quantity]) => ({ printingId, quantity }));
}

/**
 * Cartes du lot pas encore ajoutées, d'après le nombre d'exemplaires déjà ajoutés par impression. Pas d'après
 * l'identifiant de la carte : ajoutée avec son extension puis prise en photo, la même carte en change.
 */
export function cardsToAdd<T extends { printing: { id: string } }>(cards: T[], added: ReadonlyMap<string, number>): T[] {
  const left = new Map(added);
  return cards.filter(({ printing }) => {
    const count = left.get(printing.id) ?? 0;
    left.set(printing.id, count - 1);
    return count <= 0;
  });
}
