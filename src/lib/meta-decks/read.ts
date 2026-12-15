// Lecture des decks méta pour l'onglet Méta (cf. specs/decks/meta). Données publiques : aucune donnée
// d'utilisateur ; la complétion est calculée côté client à partir de la collection.

import type { Prisma, PrismaClient } from "@prisma/client";
import type { z } from "zod";
import type { metaDecksQuerySchema } from "@/lib/api-schemas";
import { previewPrinting, type PrintingLanguage } from "@/lib/cards/default-printing";
import { isLegend } from "@/lib/deck-rules";
import { matchesMetaFilter, metaFacets, type MetaFacets, type MetaFilter } from "./filters";
import type { MetaDeckStats, MetaPageKind } from "./parse";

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
  /** Sideboard publié avec la liste (cartes du catalogue), hors complétion et mode Play. */
  sideboard: { cardId: string; name: string; quantity: number }[];
  /** Cartes du deck principal introuvables dans le catalogue. */
  unknownCards: { name: string; quantity: number }[];
  /** Classements, le plus récent en premier. */
  appearances: { placement: number; kind: MetaPageKind; name: string; date: string; sourceUrl: string; stats: MetaDeckStats | null }[];
};

/** Carte d'un deck sur sa page ; sa fiche (CardModal) est lue dans le catalogue du navigateur. */
export type DeckCardLine = {
  cardId: string;
  name: string;
  quantity: number;
  imagePath: string | null;
  cardType: string | null;
};

/** Page d'un deck : le deck et ses cartes détaillées (deck principal, puis sideboard). */
export type MetaDeckDetail = MetaDeckDTO & { lines: DeckCardLine[]; sideboardLines: DeckCardLine[] };

const META_KINDS: MetaPageKind[] = ["weekly", "tournament", "season", "ljd"];

/** Champs d'une carte utiles aux decks méta et préconstruits (liste et page du deck). */
export const DECK_CARD_SELECT = {
  id: true,
  name: true,
  color: true,
  cardType: true,
  cost: true,
  printings: { where: { isActive: true }, select: { imagePath: true, language: true } },
} satisfies Prisma.CardSelect;

type DeckCardRow = Prisma.CardGetPayload<{ select: typeof DECK_CARD_SELECT }>;

const imageOf = (card: DeckCardRow, language: PrintingLanguage) => previewPrinting(card.printings, language)?.imagePath ?? null;

/**
 * Lignes détaillées d'un deck, triées par coût puis nom (le regroupement par type se fait à l'affichage) ;
 * visuels dans la langue des cartes de l'interface.
 */
export function deckCardLines(rows: { card: DeckCardRow; quantity: number }[], language: PrintingLanguage): DeckCardLine[] {
  return [...rows]
    .sort((a, b) => (a.card.cost ?? 99) - (b.card.cost ?? 99) || a.card.name.localeCompare(b.card.name))
    .map(({ card, quantity }) => ({ cardId: card.id, name: card.name, quantity, imagePath: imageOf(card, language), cardType: card.cardType }));
}

/** Legends d'un deck (visuel dans la langue des cartes compris), par nom. */
export function deckLegends(rows: { card: DeckCardRow }[], language: PrintingLanguage) {
  return rows
    .filter(({ card }) => isLegend(card))
    .map(({ card }) => ({ cardId: card.id, name: card.name, color: card.color, imagePath: imageOf(card, language) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const DECK_SELECT = {
  id: true,
  appearanceCount: true,
  cards: { select: { unknownName: true, quantity: true, sideboard: true, card: { select: DECK_CARD_SELECT } } },
  appearances: {
    orderBy: [{ event: { date: "desc" } }, { placement: "asc" }],
    select: { placement: true, tier: true, winRate: true, games: true, event: { select: { kind: true, name: true, date: true, sourceUrl: true } } },
  },
} satisfies Prisma.MetaDeckSelect;

type DeckRow = Prisma.MetaDeckGetPayload<{ select: typeof DECK_SELECT }>;

/**
 * Cartes du catalogue du deck principal ou du sideboard. Une carte du sideboard inconnue du catalogue n'est
 * pas montrée : sa place reste vide.
 */
function knownCards(row: DeckRow, sideboard: boolean) {
  return row.cards.flatMap(({ card, quantity, sideboard: side }) => (card && side === sideboard ? [{ card, quantity }] : []));
}

const byName = (rows: ReturnType<typeof knownCards>) =>
  rows.map(({ card, quantity }) => ({ cardId: card.id, name: card.name, quantity })).sort((a, b) => a.name.localeCompare(b.name));

function toMetaDeckDTO(row: DeckRow, language: PrintingLanguage): MetaDeckDTO {
  const known = knownCards(row, false);
  return {
    id: row.id,
    appearanceCount: row.appearanceCount,
    averagePlacement: averagePlacement(row.appearances.map((appearance) => appearance.placement)),
    legends: deckLegends(known, language),
    cards: byName(known),
    sideboard: byName(knownCards(row, true)),
    unknownCards: row.cards.flatMap((line) => (line.unknownName && !line.sideboard ? [{ name: line.unknownName, quantity: line.quantity }] : [])),
    appearances: row.appearances.flatMap(({ placement, tier, winRate, games, event }) => {
      // `kind` est écrit par l'import (parseMetaPage) ; une valeur inconnue ne viendrait que d'une base modifiée à la main.
      const kind = META_KINDS.find((known) => known === event.kind);
      // Aucune statistique (rapports du simulateur) : null plutôt qu'un objet vide.
      const stats = tier == null && winRate == null && games == null ? null : { tier, winRate, games };
      return kind ? [{ placement, kind, name: event.name, date: event.date.toISOString(), sourceUrl: event.sourceUrl, stats }] : [];
    }),
  };
}

/**
 * Tri « recent » : dernier classement d'abord, puis nombre d'apparitions ; « played » : l'inverse ;
 * « best » : meilleure place moyenne, puis le plus de classements à égalité.
 * Renvoie un deck de plus que demandé pour savoir s'il reste une page.
 */
export async function listMetaDecks(
  db: PrismaClient,
  sort: MetaSort,
  limit: number,
  language: PrintingLanguage,
  /** Decks retenus par les filtres ; absent : tous. */
  onlyIds?: string[],
): Promise<{ decks: MetaDeckDTO[]; hasMore: boolean }> {
  const rows =
    sort === "best"
      ? await bestPlacedRows(db, limit + 1, onlyIds)
      : await db.metaDeck.findMany({ where: onlyIds ? { id: { in: onlyIds } } : {}, orderBy: ORDER_BY[sort], take: limit + 1, select: DECK_SELECT });
  return { decks: rows.slice(0, limit).map((row) => toMetaDeckDTO(row, language)), hasMore: rows.length > limit };
}

/** Un deck méta et ses cartes détaillées, ou null s'il n'existe pas (plus). */
export async function getMetaDeck(db: PrismaClient, id: string, language: PrintingLanguage): Promise<MetaDeckDetail | null> {
  const row = await db.metaDeck.findUnique({ where: { id }, select: DECK_SELECT });
  return row
    ? {
        ...toMetaDeckDTO(row, language),
        lines: deckCardLines(knownCards(row, false), language),
        sideboardLines: deckCardLines(knownCards(row, true), language),
      }
    : null;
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
async function bestPlacedRows(db: PrismaClient, take: number, onlyIds: string[] | undefined) {
  const groups = await db.metaDeckAppearance.groupBy({
    by: ["deckId"],
    where: onlyIds ? { deckId: { in: onlyIds } } : {},
    orderBy: [{ _avg: { placement: "asc" } }, { _count: { placement: "desc" } }, { deckId: "asc" }],
    take,
  });
  const ids = groups.map((group) => group.deckId);
  const rows = await db.metaDeck.findMany({ where: { id: { in: ids } }, select: DECK_SELECT });
  const rank = new Map(ids.map((id, index) => [id, index]));
  return rows.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
}

/**
 * Filtres de l'onglet Méta : choix proposés (combinaisons de couleurs, Legends) comptés sur tous les decks,
 * et ids des decks retenus (null sans filtre). Lecture légère des seules Legends de chaque deck.
 */
export async function metaDeckFilters(db: PrismaClient, filter: MetaFilter): Promise<{ facets: MetaFacets; ids: string[] | null }> {
  const rows = await db.metaDeckCard.findMany({
    where: { sideboard: false, card: { cardType: "Legend" } },
    select: { deckId: true, card: { select: { name: true, color: true } } },
  });
  const legendsByDeck = new Map<string, { name: string; color: string | null }[]>();
  for (const { deckId, card } of rows) {
    // Toujours présente : le `where` exige une carte du catalogue.
    if (card) legendsByDeck.set(deckId, [...(legendsByDeck.get(deckId) ?? []), card]);
  }
  const active = filter.colors != null || filter.legend != null;
  return {
    facets: metaFacets([...legendsByDeck.values()]),
    ids: active ? [...legendsByDeck].flatMap(([id, legends]) => (matchesMetaFilter(legends, filter) ? [id] : [])) : null,
  };
}
