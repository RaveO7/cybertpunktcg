// Lecture des decks méta pour l'onglet Méta (cf. specs/decks/meta). Données publiques : aucune donnée
// d'utilisateur ; la complétion est calculée côté client à partir de la collection.

import type { PrismaClient } from "@prisma/client";
import type { z } from "zod";
import type { metaDecksQuerySchema } from "@/lib/api-schemas";
import { hasOwnImage } from "@/lib/card-image";
import { isLegend } from "@/lib/deck-rules";
import type { MetaPageKind } from "./parse";

export type MetaSort = z.output<typeof metaDecksQuerySchema>["sort"];

/** Decks affichés par page ; « Afficher plus » ajoute la page suivante. */
export const META_PAGE_SIZE = 24;

export type MetaDeckDTO = {
  id: string;
  appearanceCount: number;
  legends: { cardId: string; name: string; color: string | null; imagePath: string | null }[];
  /** Cartes du catalogue (Legends comprises), pour la complétion et la copie. */
  cards: { cardId: string; name: string; quantity: number }[];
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

/**
 * Tri « recent » : dernier classement d'abord, puis nombre d'apparitions ; « played » : l'inverse.
 * Renvoie un deck de plus que demandé pour savoir s'il reste une page.
 */
export async function listMetaDecks(db: PrismaClient, sort: MetaSort, limit: number): Promise<{ decks: MetaDeckDTO[]; hasMore: boolean }> {
  const orderBy =
    sort === "recent"
      ? [{ lastPlacedAt: "desc" as const }, { appearanceCount: "desc" as const }, { id: "asc" as const }]
      : [{ appearanceCount: "desc" as const }, { lastPlacedAt: "desc" as const }, { id: "asc" as const }];
  const rows = await db.metaDeck.findMany({
    orderBy,
    take: limit + 1,
    select: {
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
              color: true,
              cardType: true,
              // Visuels des Legends seulement : les autres cartes n'en affichent pas.
              printings: { where: { isActive: true, card: { cardType: "Legend" } }, select: { imagePath: true, language: true } },
            },
          },
        },
      },
      appearances: {
        orderBy: [{ event: { date: "desc" } }, { placement: "asc" }],
        select: { placement: true, event: { select: { kind: true, name: true, date: true, sourceUrl: true } } },
      },
    },
  });
  const decks = rows.slice(0, limit).map((row) => ({
    id: row.id,
    appearanceCount: row.appearanceCount,
    legends: row.cards.flatMap((line) =>
      line.cardId && line.card && isLegend(line.card)
        ? [{ cardId: line.cardId, name: line.card.name, color: line.card.color, imagePath: previewImage(line.card.printings) }]
        : [],
    ),
    cards: row.cards
      .flatMap((line) => (line.cardId && line.card ? [{ cardId: line.cardId, name: line.card.name, quantity: line.quantity }] : []))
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
