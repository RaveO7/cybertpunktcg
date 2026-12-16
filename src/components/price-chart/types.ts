/**
 * Repère placé sur la courbe (le jour du point, ou le premier jour d'historique qui suit) : un achat daté,
 * ou l'ouverture d'un produit scellé.
 */
export type ChartMarker =
  | {
      kind: "purchase";
      /** Date réelle de l'achat « AAAA-MM-JJ ». */
      day: string;
      title: string;
      quantity: number;
      unitPrice: number | null;
      currency: string | null;
    }
  | {
      kind: "opening";
      /** Date réelle de l'ouverture « AAAA-MM-JJ ». */
      day: string;
      /** Nom du produit ouvert. */
      title: string;
      /** Prix d'achat du produit (dans `currency`), null = inconnu. */
      cost: number | null;
      currency: string | null;
      /** Valeur actuelle des cartes obtenues (EUR), null = inconnue. */
      value: number | null;
    };

export type ChartPoint = {
  day: string;
  value: number;
  /** Prix d'achat cumulé à ce jour : tracé en pointillés quand il est fourni. */
  invested?: number | null;
  /** Plus / moins-value à ce jour (exemplaires avec prix d'achat). */
  profit?: number | null;
  markers?: ChartMarker[];
};
