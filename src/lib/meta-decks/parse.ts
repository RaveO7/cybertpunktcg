// Analyse d'une page méta de cyberpunk-tcg-sim.online (cf. specs/decks/meta). Seuls sont lus : l'en-tête
// du rapport (type, nom, date), le classement de chaque deck et sa liste, prise dans le lien
// « Open in deck builder » (`deck=cb-<carte>:<quantité>,…`, puis `sideboard=…`). Aucun pseudo de joueur n'est extrait.

import { z } from "zod";
import type { SourceResult } from "./source";

/** Type de rapport ; « ljd » : classement « Méta classée » de lesjoueursdudimanche.fr (cf. ljd-parse). */
export type MetaPageKind = "weekly" | "tournament" | "season" | "ljd";

/** Statistiques publiées avec un classement (LJD seulement) : chacune null si la page ne la donne pas. */
export type MetaDeckStats = { tier: string | null; winRate: number | null; games: number | null };

/** Carte d'une liste, désignée par le code du site (`cb-<nom-sous-titre>`). */
export type MetaCardEntry = { code: string; quantity: number };

/** Deck classé : deck principal (Legends comprises) et sideboard publié avec lui (vide s'il n'y en a pas). */
export type ParsedMetaDeck = { placement: number; cards: MetaCardEntry[]; sideboard: MetaCardEntry[]; stats?: MetaDeckStats };

export type ParsedMetaPage = { kind: MetaPageKind; name: string; date: Date; decks: ParsedMetaDeck[] };

const KIND_BY_LABEL: [RegExp, MetaPageKind][] = [
  [/^weekly meta snapshot/i, "weekly"],
  [/^tournament report/i, "tournament"],
  [/^ranked season report/i, "season"],
];

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const deckEntrySchema = z
  .string()
  .regex(/^cb-[a-z0-9-]{1,120}:[1-9]$/)
  .transform((entry) => {
    const [code, quantity] = entry.split(":");
    return { code, quantity: Number(quantity) };
  });

const decodeEntities = (value: string) =>
  value
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();

/**
 * Date d'un rapport : la dernière date de l'en-tête (« Nov 22–Nov 28 », « Nov 23, 2026 »,
 * « Sep 5 – Nov 15, 2026 »). Sans année écrite, celle du slug hebdo (`weekly-meta-2026-w48`) ;
 * une semaine à cheval sur deux années finit en janvier de l'année suivante.
 */
export function parseReportDate(label: string, slug: string): Date | null {
  const dates = [...label.matchAll(/\b([A-Z][a-z]{2})[a-z]*\.? (\d{1,2})(?:, (\d{4}))?/g)];
  const last = dates.at(-1);
  if (!last) return null;
  const month = MONTHS.indexOf(last[1].toLowerCase());
  if (month < 0) return null;
  let year = last[3] ? Number(last[3]) : null;
  const weekly = slug.match(/^weekly-meta-(\d{4})-w(\d{1,2})$/);
  if (year == null && weekly) year = Number(weekly[1]) + (month === 0 && Number(weekly[2]) >= 50 ? 1 : 0);
  if (year == null) return null;
  return new Date(Date.UTC(year, month, Number(last[2])));
}

/** Listes du lien « Open in deck builder » : `deck=…` et, s'il y en a un, `sideboard=…` (même format). */
function parseDeckParam(href: string): Pick<ParsedMetaDeck, "cards" | "sideboard"> | null {
  const params = new URLSearchParams(decodeEntities(href).split("?")[1] ?? "");
  const deck = params.get("deck");
  if (!deck) return null;
  const cards = z.array(deckEntrySchema).min(1).safeParse(deck.split(","));
  const side = params.get("sideboard");
  const sideboard = z.array(deckEntrySchema).safeParse(side ? side.split(",") : []);
  return cards.success && sideboard.success ? { cards: cards.data, sideboard: sideboard.data } : null;
}

/** Classement annoncé avant une liste : « #3 … » (top hebdo) ou numéro de rang (top 8, saison). */
export const PLACEMENT_MARKER = /aria-label="#(\d{1,2}) |report-rank__number"[^>]*>\s*(\d{1,2})\s*</g;

export const DECK_LINK = /href="(\/deck-builder\/\?[^"]*)"/g;

function lastPlacement(segment: string): number | null {
  const markers = [...segment.matchAll(PLACEMENT_MARKER)];
  const last = markers.at(-1);
  return last ? Number(last[1] ?? last[2]) : null;
}

export function parseMetaPage(html: string, slug: string): SourceResult<ParsedMetaPage> {
  const label = html.match(/<section[^>]*aria-labelledby="report-title"[^>]*>[\s\S]*?<p[^>]*>([^<]+)<\/p>/)?.[1];
  if (!label) return { status: "error", reason: `${slug} : en-tête du rapport introuvable` };
  const header = decodeEntities(label);
  const kind = KIND_BY_LABEL.find(([pattern]) => pattern.test(header))?.[1];
  if (!kind) return { status: "error", reason: `${slug} : type de rapport inconnu (« ${header} »)` };
  const date = parseReportDate(header, slug);
  if (!date) return { status: "error", reason: `${slug} : date illisible (« ${header} »)` };
  const crumb = html.match(/<nav[^>]*aria-label="Breadcrumb"[^>]*>[\s\S]*?aria-current="page"[^>]*>([^<]+)</)?.[1];
  const name = crumb ? decodeEntities(crumb).slice(0, 200) : slug;

  const decks: ParsedMetaDeck[] = [];
  const seen = new Set<number>();
  let from = 0;
  for (const link of html.matchAll(DECK_LINK)) {
    const end = (link.index ?? 0) + link[0].length;
    // Le bloc « Champion » répète la liste du 1er sans numéro de rang : ignoré, comme toute liste sans rang.
    const placement = lastPlacement(html.slice(from, link.index));
    from = end;
    const lists = parseDeckParam(link[1]);
    if (placement == null || !lists || seen.has(placement)) continue;
    seen.add(placement);
    decks.push({ placement, ...lists });
  }
  if (decks.length === 0) return { status: "error", reason: `${slug} : aucun deck lisible` };
  return { status: "ok", value: { kind, name, date, decks } };
}
