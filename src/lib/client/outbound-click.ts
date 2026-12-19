import type { OutboundPlacement } from "@/lib/api-schemas/audience";

/**
 * Attributs posés sur un lien ou un bouton d'achat CardNexus pour en mesurer les clics (cf. specs/site/outbound-clicks) :
 * l'emplacement, et la carte (slug public) sauf pour le deck.
 */
export function buyTrackingAttributes(placement: OutboundPlacement, card?: string) {
  return card ? { "data-buy-placement": placement, "data-buy-card": card } : { "data-buy-placement": placement };
}

/**
 * Corps de la mesure d'un clic d'achat, lu sur les attributs de l'élément cliqué (`dataset`) ; null si l'élément
 * n'est pas un lien d'achat. Le serveur valide le reste (emplacement connu, carte du catalogue).
 */
export function outboundClickBody(dataset: DOMStringMap, locale: string) {
  const placement = dataset.buyPlacement;
  if (!placement) return null;
  return dataset.buyCard ? { placement, card: dataset.buyCard, locale } : { placement, locale };
}
