// Import quotidien des decks méta (cf. specs/decks/meta). Les pages sont lues sur le réseau AVANT toute
// écriture ; chaque rapport est ensuite écrit dans sa propre transaction courte.

import type { Prisma, PrismaClient } from "@prisma/client";
import { createCardMatcher, deckFingerprint, type MetaDeckLine } from "./match";
import { parseMetaPage, type ParsedMetaPage } from "./parse";
import { LJD_GAME_PATH, LJD_SITE, parseLjdDecklist, parseLjdRanking } from "./ljd-parse";
import { createMetaSource, type MetaPageRef, type MetaSourceDeps } from "./source";

export const META_IMPORT_JOB = "meta-decks-import";
/** Un rapport plus ancien, déjà importé, n'est plus relu. */
const REFRESH_DAYS = 14;
/** Pages lues par passage : l'historique se rattrape sur plusieurs jours. */
export const MAX_PAGES = 40;
const DAY_MS = 86_400_000;

export type MetaImportResult =
  | { status: "imported"; events: number; decks: number; unreadable: string[] }
  | { status: "failed"; reason: string };

/** Rapport lu, prêt à écrire (slug et URL de la page source). */
type ReadPage = { ref: Pick<MetaPageRef, "slug" | "url">; page: ParsedMetaPage };

/** Pages à lire : jamais importées, ou importées et datées de moins de 14 jours. */
export function pagesToRead(pages: MetaPageRef[], imported: Map<string, Date>, now: Date, limit = MAX_PAGES) {
  const refreshAfter = now.getTime() - REFRESH_DAYS * DAY_MS;
  return pages
    .filter((page) => {
      const date = imported.get(page.slug);
      return !date || date.getTime() >= refreshAfter;
    })
    .slice(0, limit);
}

const cardRow = (line: MetaDeckLine, sideboard: boolean) => ({ cardId: line.cardId, unknownName: line.unknownName, quantity: line.quantity, sideboard });

async function writePage(tx: Prisma.TransactionClient, { ref, page }: ReadPage, match: ReturnType<typeof createCardMatcher>, now: Date) {
  const event = await tx.metaEvent.upsert({
    where: { slug: ref.slug },
    create: { slug: ref.slug, kind: page.kind, name: page.name, date: page.date, sourceUrl: ref.url, importedAt: now },
    update: { kind: page.kind, name: page.name, date: page.date, sourceUrl: ref.url, importedAt: now },
    select: { id: true },
  });
  // Réimport : les classements du rapport sont remplacés.
  const previous = await tx.metaDeckAppearance.findMany({ where: { eventId: event.id }, select: { deckId: true } });
  await tx.metaDeckAppearance.deleteMany({ where: { eventId: event.id } });

  const decks = page.decks.map((deck) => {
    const lines = match(deck.cards);
    const sideboard = match(deck.sideboard);
    return { placement: deck.placement, stats: deck.stats, lines, sideboard, fingerprint: deckFingerprint(lines, sideboard) };
  });
  const known = await tx.metaDeck.findMany({
    where: { fingerprint: { in: decks.map((deck) => deck.fingerprint) } },
    select: { id: true, fingerprint: true },
  });
  const idByFingerprint = new Map(known.map((deck) => [deck.fingerprint, deck.id]));
  for (const deck of decks) {
    let deckId = idByFingerprint.get(deck.fingerprint);
    if (!deckId) {
      const created = await tx.metaDeck.create({
        data: {
          fingerprint: deck.fingerprint,
          lastPlacedAt: page.date,
          appearanceCount: 0,
          cards: {
            create: [
              ...deck.lines.map((line) => cardRow(line, false)),
              ...deck.sideboard.map((line) => cardRow(line, true)),
            ],
          },
        },
        select: { id: true },
      });
      deckId = created.id;
      idByFingerprint.set(deck.fingerprint, deckId);
    }
    await tx.metaDeckAppearance.create({ data: { deckId, eventId: event.id, placement: deck.placement, ...deck.stats } });
  }

  // Compteurs et date du dernier classement recalculés ; un deck sans classement disparaît.
  const affected = [...new Set([...previous.map((row) => row.deckId), ...idByFingerprint.values()])];
  const appearances = await tx.metaDeckAppearance.findMany({
    where: { deckId: { in: affected } },
    select: { deckId: true, event: { select: { date: true } } },
  });
  const stats = new Map<string, { count: number; last: Date }>();
  for (const { deckId, event: placed } of appearances) {
    const current = stats.get(deckId);
    stats.set(deckId, {
      count: (current?.count ?? 0) + 1,
      last: current && current.last > placed.date ? current.last : placed.date,
    });
  }
  const orphans = affected.filter((deckId) => !stats.has(deckId));
  if (orphans.length > 0) await tx.metaDeck.deleteMany({ where: { id: { in: orphans } } });
  for (const [deckId, { count, last }] of stats) {
    await tx.metaDeck.update({ where: { id: deckId }, data: { appearanceCount: count, lastPlacedAt: last } });
  }
  return decks.length;
}

export async function importMetaDecks(db: PrismaClient, deps: MetaSourceDeps, now = new Date()): Promise<MetaImportResult> {
  const source = createMetaSource(deps);
  const listed = await source.listPages();
  if (listed.status === "error") return { status: "failed", reason: `plan du site : ${listed.reason}` };
  const imported = await db.metaEvent.findMany({ select: { slug: true, date: true } });
  const refs = pagesToRead(listed.value, new Map(imported.map((event) => [event.slug, event.date])), now);

  const read: ReadPage[] = [];
  const unreadable: string[] = [];
  for (const ref of refs) {
    const html = await source.fetchPage(ref.url);
    // Refus du site : on s'arrête, rien n'est écrit (jamais de contournement). Page retirée (404) :
    // signalée, sans bloquer les autres pages.
    if (html.status === "error") return { status: "failed", reason: html.reason };
    if (html.status === "gone") {
      unreadable.push(html.reason);
      continue;
    }
    const page = parseMetaPage(html.value, ref.slug);
    if (page.status === "error") unreadable.push(page.reason);
    else read.push({ ref, page: page.value });
  }

  return { status: "imported", events: read.length, decks: await writePages(db, read, now), unreadable };
}

async function writePages(db: PrismaClient, read: ReadPage[], now: Date) {
  const catalog = await db.card.findMany({ select: { id: true, slug: true, name: true, subname: true } });
  const match = createCardMatcher(catalog);
  let decks = 0;
  for (const page of read) {
    decks += await db.$transaction((tx) => writePage(tx, page, match, now), { maxWait: 10_000, timeout: 60_000 });
  }
  return decks;
}

/**
 * Issue commune des deux sources : l'échec de l'une n'empêche pas l'autre d'être importée, mais reste
 * signalé (dans `unreadable`) pour finir dans le journal des tâches.
 */
export function mergeImportResults(results: MetaImportResult[]): MetaImportResult {
  const imported = results.flatMap((result) => (result.status === "imported" ? [result] : []));
  const failures = results.flatMap((result) => (result.status === "failed" ? [result.reason] : []));
  if (imported.length === 0) return { status: "failed", reason: failures.join(" ; ") };
  return {
    status: "imported",
    events: imported.reduce((sum, result) => sum + result.events, 0),
    decks: imported.reduce((sum, result) => sum + result.decks, 0),
    unreadable: [...failures, ...imported.flatMap((result) => result.unreadable)],
  };
}

/** Rapport unique tenu à jour :le classement LJD est un instantané glissant, pas une suite de rapports. */
export const LJD_EVENT_SLUG = "ljd-meta-classee";
const LJD_EVENT_NAME = "Les Joueurs du Dimanche";

/**
 * « Méta classée » de lesjoueursdudimanche.fr : les trios de la page du jeu, chacun avec la liste de sa page.
 * Comme pour l'autre source, tout est lu avant d'écrire ; un refus du site fait échouer l'import.
 */
export async function importLjdMetaDecks(db: PrismaClient, deps: MetaSourceDeps, now = new Date()): Promise<MetaImportResult> {
  const source = createMetaSource(deps, LJD_SITE);
  const url = `${LJD_SITE}${LJD_GAME_PATH}`;
  const home = await source.fetchPage(url);
  if (home.status !== "ok") return { status: "failed", reason: `LJD : ${home.reason}` };
  const ranking = parseLjdRanking(home.value);
  if (ranking.status === "error") return { status: "failed", reason: ranking.reason };

  const decks: ParsedMetaPage["decks"] = [];
  const unreadable: string[] = [];
  for (const trio of ranking.value.trios) {
    const html = await source.fetchPage(`${LJD_SITE}${trio.path}`);
    if (html.status === "error") return { status: "failed", reason: `LJD : ${html.reason}` };
    // Liste retirée (404) ou illisible : signalée, sans bloquer les autres trios.
    const lists = html.status === "gone" ? { status: "error" as const, reason: `LJD : ${html.reason}` } : parseLjdDecklist(html.value, trio.path);
    if (lists.status === "ok") decks.push({ placement: trio.placement, ...lists.value, stats: trio.stats });
    else unreadable.push(lists.reason);
  }
  if (decks.length === 0) return { status: "failed", reason: `LJD : aucune liste lisible (${unreadable.join(" ; ")})` };
  const page: ParsedMetaPage = { kind: "ljd", name: LJD_EVENT_NAME, date: ranking.value.date, decks };
  return { status: "imported", events: 1, decks: await writePages(db, [{ ref: { slug: LJD_EVENT_SLUG, url }, page }], now), unreadable };
}
