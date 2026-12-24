// Liens vers les sites de revente : recherche par nom, ou produit et panier CardNexus quand l'id Cardmarket est connu.
// eBay, CardNexus et TCGplayer portent nos identifiants d'affiliation quand ils sont configurés.
// En dollars, TCGplayer (marché américain) remplace CardNexus.
import type { CurrencyCode } from "./parse";
import type { CardDTO, PrintingDTO } from "./types";
import { printingTitle } from "./cards/printings";

export type MarketplaceLink = {
  id: "cardmarket" | "ebay" | "cardnexus" | "tcgplayer" | "leboncoin" | "vinted";
  label: string;
  href: string;
  /** Lien d'affiliation : à marquer `rel="sponsored"`. */
  sponsored: boolean;
};

export type AffiliateConfig = {
  /** Identifiant de campagne eBay Partner Network (`campid`). */
  ebayCampaignId?: string | null;
  /** Identifiant partenaire CardNexus (`mpId` des liens af.cardnexus.link). */
  cardnexusPartnerId?: string | null;
  /** Lien de suivi TCGplayer (Impact, ex. `https://partner.tcgplayer.com/c/…/…/…`) : la page visée passe en `u`. */
  tcgplayerAffiliateUrl?: string | null;
};

const ENV_AFFILIATES: AffiliateConfig = {
  ebayCampaignId: process.env.NEXT_PUBLIC_EBAY_CAMPAIGN_ID,
  cardnexusPartnerId: process.env.NEXT_PUBLIC_CARDNEXUS_PARTNER_ID,
  tcgplayerAffiliateUrl: process.env.NEXT_PUBLIC_TCGPLAYER_AFFILIATE_URL,
};

/** Page du Cart Wizard : repli du panier tant que l'identifiant partenaire manque (aucun lien ne le pré-remplit). */
export const CARDNEXUS_CART_WIZARD_URL = "https://cardnexus.com/cart-wizard";
/** Lignes au plus dans un lien panier CardNexus (au-delà, CardNexus les ignore). */
const CARDNEXUS_CART_MAX_LINES = 400;

const CARDMARKET_LOCALES = new Set(["fr", "en", "de", "es", "it"]);
// CardNexus n'est traduit qu'en français et en anglais.
const CARDNEXUS_LOCALES = new Set(["fr", "en"]);
// En anglais : vinted.co.uk, qui montre les annonces européennes ; vinted.com (États-Unis) n'en a presque aucune.
const VINTED_HOSTS: Record<string, string> = { fr: "www.vinted.fr", de: "www.vinted.de", es: "www.vinted.es", it: "www.vinted.it" };
// Site eBay et identifiant de rotation EPN par langue (developer.ebay.com/api-docs/buy/static/ref-epn-link.html).
const EBAY_SITES: Record<string, { host: string; rotation: string }> = {
  fr: { host: "www.ebay.fr", rotation: "709-53476-19255-0" },
  de: { host: "www.ebay.de", rotation: "707-53477-19255-0" },
  es: { host: "www.ebay.es", rotation: "1185-53479-19255-0" },
  it: { host: "www.ebay.it", rotation: "724-53478-19255-0" },
};
const EBAY_DEFAULT = { host: "www.ebay.com", rotation: "711-53200-19255-0" };

/** `rel` d'un lien sortant vers un site marchand : un lien d'affiliation est déclaré sponsorisé. */
export function externalLinkRel(sponsored: boolean) {
  return sponsored ? "sponsored noopener noreferrer" : "noopener noreferrer";
}

function partnerIdOf(affiliates: AffiliateConfig) {
  return affiliates.cardnexusPartnerId?.trim() || undefined;
}

export type CardnexusTarget = {
  /** Nom anglais : celui que CardNexus indexe. */
  englishName: string;
  cardmarketProductId: number | null;
};

/** Lien d'achat CardNexus d'une impression : produit Cardmarket, sinon recherche par nom (affiliés si possible). */
export function cardnexusHref(
  target: CardnexusTarget,
  locale: string,
  affiliates: AffiliateConfig = ENV_AFFILIATES,
): { href: string; sponsored: boolean } {
  const partnerId = partnerIdOf(affiliates);
  if (!partnerId) {
    const cardnexusLocale = CARDNEXUS_LOCALES.has(locale) ? locale : "en";
    const params = new URLSearchParams({ game: "cyberpunk", q: target.englishName });
    return { href: `https://cardnexus.com/${cardnexusLocale}/search?${params}`, sponsored: false };
  }
  const base = `https://af.cardnexus.link/${encodeURIComponent(partnerId)}`;
  return {
    href:
      target.cardmarketProductId != null
        ? `${base}/cm/${target.cardmarketProductId}`
        : `${base}/${encodeURIComponent(target.englishName)}`,
    sponsored: true,
  };
}

/**
 * Lien qui ouvre le Cart Wizard CardNexus avec la liste déjà sélectionnée (toutes langues, toutes finitions).
 * null sans identifiant partenaire ou sans aucun id Cardmarket : l'appelant passe au repli.
 */
export function cardnexusCart(
  items: { cardmarketProductId: number | null; quantity: number }[],
  affiliates: AffiliateConfig = ENV_AFFILIATES,
): { href: string; excludedCopies: number } | null {
  const partnerId = partnerIdOf(affiliates);
  if (!partnerId) return null;
  const quantities = new Map<number, number>();
  let excludedCopies = 0;
  for (const item of items) {
    if (item.cardmarketProductId == null) excludedCopies += item.quantity;
    else quantities.set(item.cardmarketProductId, (quantities.get(item.cardmarketProductId) ?? 0) + item.quantity);
  }
  const lines = [...quantities];
  if (lines.length === 0) return null;
  for (const [, quantity] of lines.slice(CARDNEXUS_CART_MAX_LINES)) excludedCopies += quantity;
  const path = lines
    .slice(0, CARDNEXUS_CART_MAX_LINES)
    .map(([id, quantity]) => `${id}.${quantity}`)
    .join("~");
  return { href: `https://af.cardnexus.link/${encodeURIComponent(partnerId)}/products/cm/${path}`, excludedCopies };
}

/** Ajoute le nom du jeu pour les sites généralistes, sauf s'il figure déjà (produits scellés). */
function withGame(name: string) {
  return /cyberpunk/i.test(name) ? name : `${name} Cyberpunk TCG`;
}

const SUBTITLE_DASH = /\s+[—–]\s+/;

/** Cardmarket nomme ses produits « Nom - Sous-titre » : avec notre tiret long, la recherche ne trouve rien. */
function cardmarketName(englishName: string) {
  return englishName.replace(SUBTITLE_DASH, " - ");
}

/**
 * Recherches des sites généralistes, mesurées sur de vraies annonces (déc. 2026) : les vendeurs titrent en anglais,
 * sans tiret long et rarement avec le sous-titre. Le nom traduit ou le titre complet ne trouvent presque rien.
 * eBay, très fourni, garde le sous-titre (sans tiret) pour viser la bonne carte ; Leboncoin et Vinted, peu fournis,
 * ne gardent que le nom principal.
 */
function ebayQuery(englishName: string) {
  return withGame(englishName.replace(SUBTITLE_DASH, " "));
}

function resaleQuery(englishName: string) {
  return withGame(englishName.split(SUBTITLE_DASH)[0]);
}

function ebayHref(query: string, locale: string, campaignId: string | undefined, subId: string) {
  const site = EBAY_SITES[locale] ?? EBAY_DEFAULT;
  const params = new URLSearchParams({ _nkw: query });
  if (campaignId) {
    params.set("mkevt", "1");
    params.set("mkcid", "1");
    params.set("mkrid", site.rotation);
    params.set("campid", campaignId);
    params.set("toolid", "10001");
    params.set("customid", subId);
  }
  return `https://${site.host}/sch/i.html?${params}`;
}

/** Ajoute un paramètre à une URL qui peut déjà en porter (lien de suivi configuré). */
function withParam(base: string, name: string, value: string) {
  const url = new URL(base);
  url.searchParams.set(name, value);
  return url.toString();
}

/** Page TCGplayer, passée par le lien de suivi d'affiliation quand il est configuré. */
function tcgplayerHref(target: string, affiliates: AffiliateConfig): { href: string; sponsored: boolean } {
  const affiliateUrl = affiliates.tcgplayerAffiliateUrl?.trim() || undefined;
  return { href: affiliateUrl ? withParam(affiliateUrl, "u", target) : target, sponsored: Boolean(affiliateUrl) };
}

function tcgplayerLink(englishName: string, productId: number | null, affiliates: AffiliateConfig): MarketplaceLink {
  const target =
    productId != null
      ? `https://www.tcgplayer.com/product/${productId}`
      : `https://www.tcgplayer.com/search/cyberpunk-tcg/product?${new URLSearchParams({ q: englishName })}`;
  return { id: "tcgplayer", label: "TCGplayer", ...tcgplayerHref(target, affiliates) };
}

/**
 * Panier TCGplayer pré-rempli (Mass Entry) depuis une liste « quantité nom anglais » par ligne. TCGplayer sépare
 * nom et sous-titre par « - » là où nos noms canoniques ont « — » : sans cette conversion la carte n'est pas trouvée.
 */
export function tcgplayerMassEntry(text: string, affiliates: AffiliateConfig = ENV_AFFILIATES) {
  const entries = text
    .split("\n")
    .filter(Boolean)
    .map((line) => line.replace(/\s+[—–]\s+/g, " - "));
  const params = new URLSearchParams({ productline: "Cyberpunk TCG", c: entries.join("||") });
  return tcgplayerHref(`https://www.tcgplayer.com/massentry?${params}`, affiliates);
}

export function marketplaceLinks(
  card: CardDTO | undefined,
  printing: PrintingDTO,
  locale: string,
  currency: CurrencyCode,
  affiliates: AffiliateConfig = ENV_AFFILIATES,
): MarketplaceLink[] {
  // Tous les sites indexent ou titrent les cartes par leur nom anglais, quelle que soit la langue imprimée.
  const englishName = card?.canonicalName || card?.name || printingTitle(card, printing);
  const cardmarketLocale = CARDMARKET_LOCALES.has(locale) ? locale : "en";
  const ebayCampaignId = affiliates.ebayCampaignId?.trim() || undefined;

  const links: MarketplaceLink[] = [
    {
      id: "cardmarket",
      label: "Cardmarket",
      href: `https://www.cardmarket.com/${cardmarketLocale}/Cyberpunk/Products/Search?searchString=${encodeURIComponent(cardmarketName(englishName))}`,
      sponsored: false,
    },
    {
      id: "ebay",
      label: "eBay",
      // customid : retrouver dans le tableau de bord EPN quelle impression a généré la vente.
      href: ebayHref(ebayQuery(englishName), locale, ebayCampaignId, printing.externalId),
      sponsored: Boolean(ebayCampaignId),
    },
  ];
  if (currency === "USD") {
    links.push(tcgplayerLink(englishName, printing.tcgplayerProductId, affiliates));
    links.push(...resaleLinks(englishName, locale));
    return links;
  }
  links.push({
    id: "cardnexus",
    label: "CardNexus",
    ...cardnexusHref({ englishName, cardmarketProductId: printing.cardmarketProductId }, locale, affiliates),
  });
  links.push(...resaleLinks(englishName, locale));
  return links;
}

function resaleLinks(englishName: string, locale: string): MarketplaceLink[] {
  const encoded = encodeURIComponent(resaleQuery(englishName));
  const vinted: MarketplaceLink = {
    id: "vinted",
    label: "Vinted",
    href: `https://${VINTED_HOSTS[locale] ?? "www.vinted.co.uk"}/catalog?search_text=${encoded}`,
    sponsored: false,
  };
  // Leboncoin n'existe qu'en France : proposé seulement en français.
  if (locale !== "fr") return [vinted];
  return [{ id: "leboncoin", label: "Leboncoin", href: `https://www.leboncoin.fr/recherche?text=${encoded}`, sponsored: false }, vinted];
}
