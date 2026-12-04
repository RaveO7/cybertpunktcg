// Lecture des decks méta pour l'onglet Méta (cf. specs/decks/meta). Données publiques : aucune donnée
// d'utilisateur ; la complétion est calculée côté client à partir de la collection.

import type { Prisma, PrismaClient } from "@prisma/client";
import type { z } from "zod";
import type { metaDecksQuerySchema } from "@/lib/api-schemas";
import { loadCardTranslations, localizedRulesText, type CardTranslations } from "@/i18n/cards";
import type { Locale } from "@/i18n/config";
import { hasOwnImage } from "@/lib/card-image";
import { isLegend } from "@/lib/deck-rules";
import type { MetaPageKind } from "./parse";

export type MetaSort = z.output<typeof metaDecksQuerySchema>["sort"];

/** Decks affichés par page ; « Afficher plus » ajoute la page suivante. */
export const META_PAGE_SIZE = 24;

export type MetaDeckDTO = {
  id: string;
  appearanceCount: number;
  /** Place moyenne sur tous ses classements (1 = toujours premier) ; null sans classement. */
  averagePlacement: number | null;
  legends: { cardId: string; name: string; color: string | null; imagePath: string | null }[];
  /** Cartes du catalogue (Legends comprises), pour la complétion et la copie. */
  cards: { cardId: string; name: string; quantity: number }[];
  unknownCards: { name: string; quantity: number }[];
  /** Classements, le plus récent en premier. */
  appearances: { placement: number; kind: MetaPageKind; name: string; date: string; sourceUrl: string }[];
};

/** Carte d'un deck sur sa page : visuel, caractéristiques et texte de règles dans la langue de la page. */
export type DeckCardLine = {
  cardId: string;
  slug: string;
  name: string;
  quantity: number;
  imagePath: string | null;
  rulesText: string | null;
  cardType: string | null;
  color: string | null;
  cost: number | null;
  power: number | null;
  ram: number | null;
};

/** Page d'un deck : le deck et ses cartes détaillées. */
export type MetaDeckDetail = MetaDeckDTO & { lines: DeckCardLine[] };

const META_KINDS: MetaPageKind[] = ["weekly", "tournament", "season"];

/** Visuel d'une carte : un tirage anglais avec image de préférence. */
export function previewImage(printings: { imagePath: string | null; language: string }[]) {
  const withImage = printings.filter((printing) => hasOwnImage(printing.imagePath));
  return (withImage.find((printing) => printing.language === "en") ?? withImage[0])?.imagePath ?? null;
}

/** Champs d'une carte utiles aux decks méta et préconstruits (liste et page du deck). */
export const DECK_CARD_SELECT = {
  id: true,
  name: true,
  slug: true,
  rulesText: true,
  color: true,
  cardType: true,
  cost: true,
  power: true,
  ram: true,
  printings: { where: { isActive: true }, select: { imagePath: true, language: true, printedRulesText: true } },
} satisfies Prisma.CardSelect;

type DeckCardRow = Prisma.CardGetPayload<{ select: typeof DECK_CARD_SELECT }>;

/** Lignes détaillées d'un deck, triées par coût puis nom (le regroupement par type se fait à l'affichage). */
export function deckCardLines(rows: { card: DeckCardRow; quantity: number }[], locale: Locale, translations: CardTranslations): DeckCardLine[] {
  return rows
    .map(({ card, quantity }) => ({
      cardId: card.id,
      slug: card.slug,
      name: card.name,
      quantity,
      imagePath: previewImage(card.printings),
      rulesText: localizedRulesText(card, card.printings, locale, translations),
      cardType: card.cardType,
      color: card.color,
      cost: card.cost,
      power: card.power,
      ram: card.ram,
    }))
    .sort((a, b) => (a.cost ?? 99) - (b.cost ?? 99) || a.name.localeCompare(b.name));
}

/** Legends d'un deck (visuel compris), par nom. */
export function deckLegends(rows: { card: DeckCardRow }[]) {
  return rows
    .filter(({ card }) => isLegend(card))
    .map(({ card }) => ({ cardId: card.id, name: card.name, color: card.color, imagePath: previewImage(card.printings) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const DECK_SELECT = {
  id: true,
  appearanceCount: true,
  cards: { select: { unknownName: true, quantity: true, card: { select: DECK_CARD_SELECT } } },
  appearances: {
    orderBy: [{ event: { date: "desc" } }, { placement: "asc" }],
    select: { placement: true, event: { select: { kind: true, name: true, date: true, sourceUrl: true } } },
  },
} satisfies Prisma.MetaDeckSelect;

type DeckRow = Prisma.MetaDeckGetPayload<{ select: typeof DECK_SELECT }>;

function knownCards(row: DeckRow) {
  return row.cards.flatMap(({ card, quantity }) => (card ? [{ card, quantity }] : []));
}

function toMetaDeckDTO(row: DeckRow): MetaDeckDTO {
  const known = knownCards(row);
  return {
    id: row.id,
    appearanceCount: row.appearanceCount,
    averagePlacement: averagePlacement(row.appearances.map((appearance) => appearance.placement)),
    legends: deckLegends(known),
    cards: known.map(({ card, quantity }) => ({ cardId: card.id, name: card.name, quantity })).sort((a, b) => a.name.localeCompare(b.name)),
    unknownCards: row.cards.flatMap((line) => (line.unknownName ? [{ name: line.unknownName, quantity: line.quantity }] : [])),
    appearances: row.appearances.flatMap(({ placement, event }) => {
      // `kind` est écrit par l'import (parseMetaPage) ; une valeur inconnue ne viendrait que d'une base modifiée à la main.
      const kind = META_KINDS.find((known) => known === event.kind);
      return kind ? [{ placement, kind, name: event.name, date: event.date.toISOString(), sourceUrl: event.sourceUrl }] : [];
    }),
  };
}

/**
 * Tri « recent » : dernier classement d'abord, puis nombre d'apparitions ; « played » : l'inverse ;
 * « best » : meilleure place moyenne, puis le plus de classements à égalité.
 * Renvoie un deck de plus que demandé pour savoir s'il reste une page.
 */
export async function listMetaDecks(db: PrismaClient, sort: MetaSort, limit: number): Promise<{ decks: MetaDeckDTO[]; hasMore: boolean }> {
  const rows = sort === "best" ? await bestPlacedRows(db, limit + 1) : await db.metaDeck.findMany({ orderBy: ORDER_BY[sort], take: limit + 1, select: DECK_SELECT });
  return { decks: rows.slice(0, limit).map(toMetaDeckDTO), hasMore: rows.length > limit };
}

/** Un deck méta et ses cartes détaillées, ou null s'il n'existe pas (plus). */
export async function getMetaDeck(db: PrismaClient, id: string, locale: Locale): Promise<MetaDeckDetail | null> {
  const [row, translations] = await Promise.all([db.metaDeck.findUnique({ where: { id }, select: DECK_SELECT }), loadCardTranslations(locale)]);
  return row ? { ...toMetaDeckDTO(row), lines: deckCardLines(knownCards(row), locale, translations) } : null;
}

const ORDER_BY = {
  recent: [{ lastPlacedAt: "desc" }, { appearanceCount: "desc" }, { id: "asc" }],
  played: [{ appearanceCount: "desc" }, { lastPlacedAt: "desc" }, { id: "asc" }],
} satisfies Record<Exclude<MetaSort, "best">, Prisma.MetaDeckOrderByWithRelationInput[]>;

/** Moyenne des places, ou null sans classement. */
export function averagePlacement(placements: number[]) {
  return placements.length ? placements.reduce((sum, placement) => sum + placement, 0) / placements.length : null;
}

/** Tri par place moyenne : calculé par la base (groupBy), puis decks relus dans cet ordre. */
async function bestPlacedRows(db: PrismaClient, take: number) {
  const groups = await db.metaDeckAppearance.groupBy({
    by: ["deckId"],
    orderBy: [{ _avg: { placement: "asc" } }, { _count: { placement: "desc" } }, { deckId: "asc" }],
    take,
  });
  const ids = groups.map((group) => group.deckId);
  const rows = await db.metaDeck.findMany({ where: { id: { in: ids } }, select: DECK_SELECT });
  const rank = new Map(ids.map((id, index) => [id, index]));
  return rows.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
}
