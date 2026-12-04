// Lecture des decks méta pour l'onglet Méta (cf. specs/decks/meta). Données publiques : aucune donnée
// d'utilisateur ; la complétion est calculée côté client à partir de la collection.

import type { Prisma, PrismaClient } from "@prisma/client";
import type { z } from "zod";
import type { metaDecksQuerySchema } from "@/lib/api-schemas";
import { loadCardTranslations, localizedRulesText } from "@/i18n/cards";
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
  /** Cartes du catalogue (Legends comprises) ; `rulesText` dans la langue de la page. */
  cards: { cardId: string; name: string; quantity: number; imagePath: string | null; rulesText: string | null }[];
  unknownCards: { name: string; quantity: number }[];
  /** Classements, le plus récent en premier. */
  appearances: { placement: number; kind: MetaPageKind; name: string; date: string; sourceUrl: string }[];
};

const META_KINDS: MetaPageKind[] = ["weekly", "tournament", "season"];

/** Visuel d'une Legend : un tirage anglais avec image de préférence (comme la liste des decks). */
export function previewImage(printings: { imagePath: string | null; language: string }[]) {
  const withImage = printings.filter((printing) => hasOwnImage(printing.imagePath));
  return (withImage.find((printing) => printing.language === "en") ?? withImage[0])?.imagePath ?? null;
}

const DECK_SELECT = {
  id: true,
  appearanceCount: true,
  cards: {
    select: {
      cardId: true,
      unknownName: true,
      quantity: true,
      card: {
        select: {
          name: true,
          slug: true,
          rulesText: true,
          color: true,
          cardType: true,
          // Visuel de chaque carte : Legends sur la carte du deck, toutes dans la fenêtre « Voir les cartes ».
          printings: { where: { isActive: true }, select: { imagePath: true, language: true, printedRulesText: true } },
        },
      },
    },
  },
  appearances: {
    orderBy: [{ event: { date: "desc" } }, { placement: "asc" }],
    select: { placement: true, event: { select: { kind: true, name: true, date: true, sourceUrl: true } } },
  },
} satisfies Prisma.MetaDeckSelect;

/**
 * Tri « recent » : dernier classement d'abord, puis nombre d'apparitions ; « played » : l'inverse ;
 * « best » : meilleure place moyenne, puis le plus de classements à égalité.
 * Renvoie un deck de plus que demandé pour savoir s'il reste une page.
 */
export async function listMetaDecks(
  db: PrismaClient,
  sort: MetaSort,
  limit: number,
  locale: Locale,
): Promise<{ decks: MetaDeckDTO[]; hasMore: boolean }> {
  const [rows, translations] = await Promise.all([
    sort === "best" ? bestPlacedRows(db, limit + 1) : db.metaDeck.findMany({ orderBy: ORDER_BY[sort], take: limit + 1, select: DECK_SELECT }),
    loadCardTranslations(locale),
  ]);
  const decks = rows.slice(0, limit).map((row) => ({
    id: row.id,
    appearanceCount: row.appearanceCount,
    averagePlacement: averagePlacement(row.appearances.map((appearance) => appearance.placement)),
    legends: row.cards.flatMap((line) =>
      line.cardId && line.card && isLegend(line.card)
        ? [{ cardId: line.cardId, name: line.card.name, color: line.card.color, imagePath: previewImage(line.card.printings) }]
        : [],
    ),
    cards: row.cards
      .flatMap((line) => (line.cardId && line.card ? [{ cardId: line.cardId, name: line.card.name, quantity: line.quantity, imagePath: previewImage(line.card.printings), rulesText: localizedRulesText(line.card, line.card.printings, locale, translations) }] : []))
      .sort((a, b) => a.name.localeCompare(b.name)),
    unknownCards: row.cards.flatMap((line) => (line.unknownName ? [{ name: line.unknownName, quantity: line.quantity }] : [])),
    appearances: row.appearances.flatMap(({ placement, event }) => {
      // `kind` est écrit par l'import (parseMetaPage) ; une valeur inconnue ne viendrait que d'une base modifiée à la main.
      const kind = META_KINDS.find((known) => known === event.kind);
      return kind ? [{ placement, kind, name: event.name, date: event.date.toISOString(), sourceUrl: event.sourceUrl }] : [];
    }),
  }));
  decks.forEach((deck) => deck.legends.sort((a, b) => a.name.localeCompare(b.name)));
  return { decks, hasMore: rows.length > limit };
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
