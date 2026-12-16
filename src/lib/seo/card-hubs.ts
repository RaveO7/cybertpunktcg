/**
 * Pages carrefour du catalogue public : toutes les cartes d'une extension, d'une affiliation, d'un
 * illustrateur, d'une couleur ou d'un personnage. Elles relient les fiches entre elles et répondent aux
 * recherches « cartes Arasaka », « Welcome to Night City liste des cartes », « Goro Takemura »… Un
 * regroupement de moins de HUB_MIN_CARDS cartes (selon son type) n'a pas de page (trop pauvre pour être indexé).
 */

import type { PublicRouteKey } from "@/i18n/paths";
import { canonicalCharacterNames, characterCardNames } from "@/lib/seo/card-characters";
import type { PublicCard } from "@/lib/seo/public-catalog";
import { CARD_TEXT_LOCALE } from "@/i18n/cards";
import { LOCALES, type Locale } from "@/i18n/config";

export const HUB_KINDS = ["set", "affiliation", "artist", "color", "character"] as const;
export type HubKind = (typeof HUB_KINDS)[number];

/**
 * Cartes minimum par page. Un personnage a sa page dès une carte : on cherche son nom, pas une liste.
 * Extensions, affiliations, illustrateurs : à 3 cartes, Google les explorait sans les indexer (Search Console, déc. 2026).
 */
export const HUB_MIN_CARDS = { set: 4, affiliation: 4, artist: 4, color: 3, character: 1 } as const satisfies Record<HubKind, number>;

/** Route publique de chaque type de page carrefour. */
export const HUB_ROUTES = {
  set: "cardSet",
  affiliation: "cardAffiliation",
  artist: "cardArtist",
  color: "cardColor",
  character: "cardCharacter",
} as const satisfies Record<HubKind, PublicRouteKey>;

/** Valeur d'un regroupement : identifiant d'URL et libellé (nom d'extension, affiliation, illustrateur, code couleur, personnage). */
export type HubValue = { slug: string; label: string };

export type CardHub = HubValue & { kind: HubKind; cards: PublicCard[] };

/** Lettres sans décomposition Unicode (NFD ne les ramène pas à une lettre latine de base). */
const LATIN_LETTERS: Record<string, string> = { ł: "l", ø: "o", đ: "d", ß: "ss", æ: "ae", œ: "oe" };

/**
 * « Tyger Claws » → « tyger-claws », « Maine's Crew » → « maine-s-crew », « Welcome to Night City — Retail » →
 * « welcome-to-night-city-retail », « Łukasz Poller » → « lukasz-poller ».
 */
export function hubSlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[łøđßæœ]/g, (letter) => LATIN_LETTERS[letter])
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function unique(values: HubValue[]): HubValue[] {
  return [...new Map(values.map((value) => [value.slug, value])).values()];
}

/**
 * Regroupements auxquels appartient une carte. Extensions : celles de ses impressions anglaises (les
 * éditions françaises reprennent les mêmes cartes, elles feraient des pages en double). Personnages :
 * sous leur nom canonique (`characters`, calculé sur tout le catalogue).
 */
function hubValuesOfCard(card: PublicCard, kind: HubKind, characters: Map<string, string>): HubValue[] {
  const values = (() => {
    switch (kind) {
      case "set":
        return card.printings.filter((printing) => printing.language === CARD_TEXT_LOCALE).map((printing) => printing.setName);
      case "affiliation":
        return card.tags;
      case "artist":
        return card.printings.flatMap((printing) => (printing.artist ? [printing.artist] : []));
      case "color":
        return card.color ? [card.color] : [];
      case "character":
        return characterCardNames(card).map((name) => characters.get(name) ?? name);
    }
  })();
  return unique(values.map((label) => ({ slug: hubSlug(label), label })).filter((value) => value.slug !== ""));
}

/** Pages carrefour d'un type, de la plus fournie à la moins fournie (cartes dans l'ordre du catalogue). */
export function cardHubs(cards: PublicCard[], kind: HubKind): CardHub[] {
  const hubs = new Map<string, CardHub>();
  const characters = kind === "character" ? canonicalCharacterNames(cards) : new Map<string, string>();
  for (const card of cards) {
    for (const value of hubValuesOfCard(card, kind, characters)) {
      const hub = hubs.get(value.slug);
      if (hub) hub.cards.push(card);
      else hubs.set(value.slug, { ...value, kind, cards: [card] });
    }
  }
  return [...hubs.values()]
    .filter((hub) => hub.cards.length >= HUB_MIN_CARDS[kind])
    .sort((a, b) => b.cards.length - a.cards.length || a.label.localeCompare(b.label));
}

/** Toutes les pages carrefour, par type. */
export function allCardHubs(cards: PublicCard[]): Record<HubKind, CardHub[]> {
  return Object.fromEntries(HUB_KINDS.map((kind) => [kind, cardHubs(cards, kind)])) as Record<HubKind, CardHub[]>;
}

export function findCardHub(cards: PublicCard[], kind: HubKind, slug: string): CardHub | null {
  return cardHubs(cards, kind).find((hub) => hub.slug === slug) ?? null;
}

/** Jusqu'à `limit` autres cartes d'une page carrefour, les plus proches de `card` dans l'ordre du catalogue. */
export function nearestInHub(hub: CardHub, cards: PublicCard[], card: PublicCard, limit: number): PublicCard[] {
  const position = new Map(cards.map((entry, index) => [entry.slug, index]));
  const origin = position.get(card.slug) ?? 0;
  return hub.cards
    .filter((other) => other.slug !== card.slug)
    .map((other) => ({ other, distance: Math.abs((position.get(other.slug) ?? 0) - origin) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
    .map(({ other }) => other);
}

/** Pages carrefour d'une carte qui existent (au moins HUB_MIN_CARDS cartes), par type. */
export function hubsOfCard(hubs: Record<HubKind, CardHub[]>, card: PublicCard, kind: HubKind): CardHub[] {
  return hubs[kind].filter((hub) => hub.cards.some((other) => other.slug === card.slug));
}

/**
 * Langues où une page carrefour est indexée. Personnage : seulement celles où toutes ses cartes ont leur
 * texte traduit, comme les fiches (sinon la page reprend le texte anglais : un doublon pour les moteurs).
 * Autres types : toutes, comme avant.
 */
export function hubIndexableLocales(hub: CardHub, cardsByLocale: ReadonlyMap<Locale, PublicCard[]>): Locale[] {
  if (hub.kind !== "character") return [...LOCALES];
  const slugs = new Set(hub.cards.map((card) => card.slug));
  return LOCALES.filter((locale) => (cardsByLocale.get(locale) ?? []).filter((card) => card.translated && slugs.has(card.slug)).length === slugs.size);
}
