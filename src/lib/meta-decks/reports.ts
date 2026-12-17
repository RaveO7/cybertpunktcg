// Lecture des rapports méta pour leurs pages publiques (cf. specs/decks/meta-reports). Données publiques,
// aucun pseudo : le classement LJD, relevé en continu, n'a pas de page.

import type { Prisma, PrismaClient } from "@prisma/client";
import type { PrintingLanguage } from "@/lib/cards/default-printing";
import { isLegend } from "@/lib/deck-rules";
import { DECK_CARD_SELECT, deckLegends } from "./read";
import { summarizeArchetypes, type Archetype, type ReportLegend, type ReportRow } from "./report-summary";

export const REPORT_KINDS = ["weekly", "tournament", "season"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

const reportKind = (kind: string): ReportKind | null => REPORT_KINDS.find((known) => known === kind) ?? null;

export type MetaReportSummary = {
  slug: string;
  kind: ReportKind;
  name: string;
  date: Date;
  importedAt: Date;
  sourceUrl: string;
  /** Nombre de decks classés. */
  decks: number;
  /** Legends du deck classé 1er (vide si le rapport n'a aucun classement). */
  winner: ReportLegend[];
};

export type MetaReportLink = { slug: string; name: string };

export type MetaReport = MetaReportSummary & {
  rows: ReportRow[];
  previous: MetaReportLink | null;
  next: MetaReportLink | null;
  /** Archétypes du rapport précédent du même type, ou null s'il n'y en a pas. */
  previousArchetypes: Archetype[] | null;
};

const EVENT_SELECT = { id: true, slug: true, kind: true, name: true, date: true, importedAt: true, sourceUrl: true } satisfies Prisma.MetaEventSelect;

const WITH_PAGE = { kind: { in: [...REPORT_KINDS] } } satisfies Prisma.MetaEventWhereInput;

const LEGEND_LINES = { where: { sideboard: false, card: { cardType: "Legend" } }, select: { card: { select: DECK_CARD_SELECT } } } satisfies Prisma.MetaDeckCardFindManyArgs;

const ROW_SELECT = {
  placement: true,
  tier: true,
  winRate: true,
  games: true,
  deck: {
    select: {
      id: true,
      cards: { select: { quantity: true, sideboard: true, card: { select: { ...DECK_CARD_SELECT, slug: true } } } },
    },
  },
} satisfies Prisma.MetaDeckAppearanceSelect;

type AppearanceRow = Prisma.MetaDeckAppearanceGetPayload<{ select: typeof ROW_SELECT }>;

const knownLegends = (lines: { card: Prisma.CardGetPayload<{ select: typeof DECK_CARD_SELECT }> | null }[], language: PrintingLanguage) =>
  deckLegends(
    lines.flatMap(({ card }) => (card ? [{ card }] : [])),
    language,
  );

function toReportRow({ placement, tier, winRate, games, deck }: AppearanceRow, language: PrintingLanguage): ReportRow {
  return {
    deckId: deck.id,
    placement,
    legends: knownLegends(
      deck.cards.filter((line) => !line.sideboard),
      language,
    ),
    lines: deck.cards.map(({ quantity, sideboard, card }) => ({
      card: card ? { id: card.id, slug: card.slug, name: card.name } : null,
      quantity,
      sideboard,
      legend: card ? isLegend(card) : false,
    })),
    stats: tier == null && winRate == null && games == null ? null : { tier, winRate, games },
  };
}

async function reportRows(db: PrismaClient, eventId: string, language: PrintingLanguage): Promise<ReportRow[]> {
  const rows = await db.metaDeckAppearance.findMany({ where: { eventId }, orderBy: { placement: "asc" }, select: ROW_SELECT });
  return rows.map((row) => toReportRow(row, language));
}

/** Rapports qui ont une page, du plus récent au plus ancien, avec les Legends de leur vainqueur. */
export async function listMetaReports(db: PrismaClient, language: PrintingLanguage, take?: number): Promise<MetaReportSummary[]> {
  const events = await db.metaEvent.findMany({
    where: WITH_PAGE,
    orderBy: [{ date: "desc" }, { slug: "asc" }],
    take,
    select: { ...EVENT_SELECT, _count: { select: { appearances: true } }, appearances: { orderBy: { placement: "asc" }, take: 1, select: { deck: { select: { cards: LEGEND_LINES } } } } },
  });
  return events.flatMap(({ id: _id, _count, appearances, kind, ...event }) => {
    const known = reportKind(kind);
    return known ? [{ ...event, kind: known, decks: _count.appearances, winner: knownLegends(appearances[0]?.deck.cards ?? [], language) }] : [];
  });
}

/** Date du dernier import parmi les rapports qui ont une page (sitemap), ou null sans rapport. */
export async function latestReportImport(db: PrismaClient): Promise<Date | null> {
  const { _max } = await db.metaEvent.aggregate({ where: WITH_PAGE, _max: { importedAt: true } });
  return _max.importedAt;
}

/** Slugs et dates d'import des rapports qui ont une page (sitemap). */
export function listReportSlugs(db: PrismaClient) {
  return db.metaEvent.findMany({ where: WITH_PAGE, orderBy: { date: "desc" }, select: { slug: true, importedAt: true } });
}

/** Un rapport et son contexte (précédent, suivant, archétypes du précédent), ou null : slug inconnu ou rapport LJD. */
export async function getMetaReport(db: PrismaClient, slug: string, language: PrintingLanguage): Promise<MetaReport | null> {
  const event = await db.metaEvent.findUnique({ where: { slug }, select: EVENT_SELECT });
  const kind = event ? reportKind(event.kind) : null;
  if (!event || !kind) return null;
  const link = { slug: true, name: true, id: true } as const;
  const [rows, previous, next] = await Promise.all([
    reportRows(db, event.id, language),
    db.metaEvent.findFirst({ where: { kind, date: { lt: event.date } }, orderBy: { date: "desc" }, select: link }),
    db.metaEvent.findFirst({ where: { kind, date: { gt: event.date } }, orderBy: { date: "asc" }, select: link }),
  ]);
  const { id: _id, ...summary } = event;
  return {
    ...summary,
    kind,
    decks: rows.length,
    winner: rows[0]?.legends ?? [],
    rows,
    previous: previous ? { slug: previous.slug, name: previous.name } : null,
    next: next ? { slug: next.slug, name: next.name } : null,
    previousArchetypes: previous ? summarizeArchetypes(await reportRows(db, previous.id, language)) : null,
  };
}
