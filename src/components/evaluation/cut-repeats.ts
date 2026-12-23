type FoundCard = { photoId: string; source: string; printing: { cardId: string }; visible: number };

/** Moins de la moitié visible : carte de la photo voisine qui dépasse sur celle-ci. */
export const CUT_SHARE = 0.5;

/**
 * Cartes trouvées, sans celles que le bord de la photo coupe et qu'on voit mieux sur une autre photo. Comparées par
 * carte et non par tirage : un petit morceau ne suffit pas à reconnaître la version. Vue nulle part ailleurs, une
 * carte coupée est gardée.
 */
export function dropCutRepeats<Card extends FoundCard>(cards: Card[]): Card[] {
  return cards.filter(
    (card) =>
      card.visible >= CUT_SHARE ||
      !cards.some((other) => other.source === card.source && other.photoId !== card.photoId && other.printing.cardId === card.printing.cardId && other.visible > card.visible),
  );
}
