/** Cartes d'un lot regroupées par impression, pour l'ajout groupé à la collection. */
export function lotLines(cards: { printing: { id: string } }[]): { printingId: string; quantity: number }[] {
  const quantities = new Map<string, number>();
  for (const { printing } of cards) quantities.set(printing.id, (quantities.get(printing.id) ?? 0) + 1);
  return [...quantities].map(([printingId, quantity]) => ({ printingId, quantity }));
}
