// Annuaire des tournois publics (cf. specs/tournaments/discovery) : tournois du site et tournois
// officiels importés (src/lib/official-events). Côté site, filtres simples en SQL (lieu, boîte
// englobante du rayon, dates, format, prix), puis en mémoire ce qui dépend des inscrits (places
// restantes, inscriptions ouvertes) et la distance exacte. Les deux sources sont ensuite fusionnées.

import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import type { directoryQuerySchema } from "@/lib/api-schemas";
import { boundingBox, haversineKm, roundDistanceKm, type Point } from "@/lib/geo/distance";
import { cityKey } from "@/lib/geo/location";
import { lastJobSuccess } from "@/lib/job-status";
import { officialCountries, searchOfficialEvents, type OfficialQuery, type OfficialTournamentSummary } from "@/lib/official-events/directory";
import { OFFICIAL_IMPORT_JOB } from "@/lib/official-events/import";
import type { OfficialFormat } from "@/lib/official-events/mapping";
import { prisma } from "@/lib/prisma";
import { nameMatchesKind, type EventKind } from "./event-kind";
import { buildPublicSummary, buildPublicView, type PublicTournamentSummary } from "./public-view";
import { loadTournament } from "./repository";

/** Un tournoi commencé reste listé 4 h (le temps d'une session), puis disparaît. */
const LISTED_AFTER_START_MS = 4 * 60 * 60_000;
export const DIRECTORY_PAGE_SIZE = 50;
export const DIRECTORY_MAP_PLACES = 5000;
/** Tournois détaillés dans le résumé d'un lieu de la carte. */
export const PLACE_PREVIEW = 3;
/** Plafond de lignes lues en base avant les filtres en mémoire. */
const SCAN_LIMIT = 2000;

export type DirectorySource = "site" | "official";

export type DirectoryQuery = {
  source?: DirectorySource;
  country?: string;
  region?: string;
  city?: string;
  near?: Point & { radiusKm: number };
  from?: Date;
  to?: Date;
  format?: "boutique" | "competitif";
  matchType?: "bo1" | "bo3";
  price?: "free" | "paid";
  /** Type de jeu (construit, scellé, libre) : seuls les tournois officiels le renseignent. */
  game?: OfficialFormat;
  kind?: EventKind;
  seatsOnly?: boolean;
  openOnly?: boolean;
  shop?: string;
  sort?: "date" | "distance";
  page?: number;
};

export type DirectoryEntry = ({ source: "site" } & PublicTournamentSummary) | ({ source: "official" } & OfficialTournamentSummary);

export type DirectoryResult = {
  total: number;
  page: number;
  pageSize: number;
  entries: DirectoryEntry[];
  /** Dernière mise à jour des tournois officiels (ISO), null avant le premier import. */
  officialUpdatedAt: string | null;
};

/** Résumé d'un tournoi dans la bulle d'un lieu de la carte. */
export type MapPlaceItem = { name: string; startsAt: string | null; timeZone: string | null } & (
  | { source: "site"; id: string }
  | { source: "official"; url: string }
);

export type MapPlace = { lat: number; lng: number; total: number; verified: boolean; items: MapPlaceItem[] };

export type DirectoryMapResult = { total: number; places: MapPlace[]; officialUpdatedAt: string | null };

const summarySelect = {
  id: true,
  name: true,
  status: true,
  startsAt: true,
  timeZone: true,
  venueName: true,
  city: true,
  region: true,
  country: true,
  lat: true,
  lng: true,
  format: true,
  matchType: true,
  entryFeeCents: true,
  currency: true,
  maxPlayers: true,
  registrationOpen: true,
  players: { select: { id: true, status: true, createdAt: true } },
  shop: { select: { slug: true, name: true, status: true, logoUpdatedAt: true } },
} satisfies Prisma.TournamentSelect;

type SummaryRow = Prisma.TournamentGetPayload<{ select: typeof summarySelect }>;

/**
 * Instant après lequel un tournoi doit commencer pour être listé : à venir, ou en cours depuis moins
 * de 4 h. `startsAt` est un instant absolu (saisi avec son décalage horaire), donc la comparaison vaut
 * quel que soit le fuseau du tournoi ou du visiteur.
 */
export function listedSince(now: Date) {
  return new Date(now.getTime() - LISTED_AFTER_START_MS);
}

/** Conditions communes : public, à venir ou en cours depuis moins de 4 h. */
export function listedWhere(now: Date): Prisma.TournamentWhereInput {
  return {
    visibility: "public",
    status: { notIn: ["termine", "annule"] },
    startsAt: { gt: listedSince(now) },
    lat: { not: null },
    lng: { not: null },
  };
}

/** Filtres validés (directoryQuerySchema) → requête d'annuaire. */
export function directoryQueryFromParams(params: z.output<typeof directoryQuerySchema>): DirectoryQuery {
  return {
    source: params.source,
    country: params.country,
    region: params.region,
    city: params.city,
    near: params.near,
    from: params.from ? new Date(params.from) : undefined,
    to: params.to ? new Date(params.to) : undefined,
    format: params.format,
    matchType: params.match,
    price: params.price,
    game: params.game,
    kind: params.kind,
    seatsOnly: params.seats,
    openOnly: params.open,
    shop: params.shop,
    sort: params.sort,
    page: params.page,
  };
}

/** Requête des tournois officiels, ou null si un filtre actif ne peut pas être vérifié sur eux. */
export function officialQueryFor(query: DirectoryQuery, now: Date): OfficialQuery | null {
  if (query.source === "site") return null;
  if (query.format || query.matchType || query.region || query.city || query.shop || query.seatsOnly) return null;
  return {
    listedAfter: listedSince(now),
    country: query.country,
    near: query.near,
    from: query.from,
    to: query.to,
    price: query.price,
    openOnly: query.openOnly,
    game: query.game,
    kind: query.kind,
  };
}

function buildWhere(query: DirectoryQuery, now: Date): Prisma.TournamentWhereInput {
  const and: Prisma.TournamentWhereInput[] = [listedWhere(now)];
  if (query.country) and.push({ country: query.country });
  if (query.region) and.push({ region: query.region });
  if (query.city) and.push({ cityKey: cityKey(query.city) });
  if (query.near) {
    const box = boundingBox(query.near, query.near.radiusKm);
    and.push({ lat: { gte: box.minLat, lte: box.maxLat }, lng: { gte: box.minLng, lte: box.maxLng } });
  }
  if (query.from) and.push({ startsAt: { gte: query.from } });
  if (query.to) and.push({ startsAt: { lt: query.to } });
  if (query.format) and.push({ format: query.format });
  if (query.matchType) and.push({ matchType: query.matchType });
  if (query.price === "free") and.push({ entryFeeCents: null });
  if (query.price === "paid") and.push({ entryFeeCents: { not: null } });
  if (query.shop) and.push({ shop: { slug: query.shop, status: { not: "rejected" } } });
  return { AND: and };
}

const isVerified = (entry: DirectoryEntry) => entry.source === "site" && (entry.shop?.verified ?? false);

function byDate(a: DirectoryEntry, b: DirectoryEntry) {
  return (a.startsAt ?? "").localeCompare(b.startsAt ?? "");
}

export function sortEntries(rows: DirectoryEntry[], sort: "date" | "distance") {
  return rows.sort((a, b) => {
    if (sort === "distance" && a.distanceKm !== null && b.distanceKm !== null) {
      const diff = a.distanceKm - b.distanceKm;
      if (diff) return diff;
    } else {
      const diff = byDate(a, b);
      if (diff) return diff;
    }
    return Number(isVerified(b)) - Number(isVerified(a)) || byDate(a, b) || a.id.localeCompare(b.id);
  });
}

/** Tournois du site correspondant aux filtres (volume modeste : tout est lu, plafonné). */
async function searchSiteTournaments(query: DirectoryQuery, now: Date): Promise<DirectoryEntry[]> {
  if (query.source === "official" || query.game) return [];
  const rows: SummaryRow[] = await prisma.tournament.findMany({
    where: buildWhere(query, now),
    select: summarySelect,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: SCAN_LIMIT,
  });
  const near = query.near;
  let summaries = rows.flatMap((row) => {
    let distance: number | null = null;
    if (near) {
      distance = haversineKm(near, { lat: row.lat!, lng: row.lng! });
      if (distance > near.radiusKm) return [];
    }
    return [buildPublicSummary(row, distance === null ? null : roundDistanceKm(distance))];
  });
  if (query.seatsOnly) summaries = summaries.filter((row) => row.seatsLeft === null || row.seatsLeft > 0);
  if (query.openOnly) summaries = summaries.filter((row) => row.registrationOpen);
  const kind = query.kind;
  if (kind) summaries = summaries.filter((row) => nameMatchesKind(row.name, kind));
  return summaries.map((row) => ({ source: "site", ...row }));
}

async function officialUpdatedAt() {
  return (await lastJobSuccess(OFFICIAL_IMPORT_JOB))?.toISOString() ?? null;
}

export async function searchPublicTournaments(query: DirectoryQuery, now = new Date()): Promise<DirectoryResult> {
  const page = Math.max(1, query.page ?? 1);
  const sort = query.sort === "distance" && query.near ? "distance" : "date";
  const official = officialQueryFor(query, now);
  // Tri par date sans point : les N premiers de chaque source suffisent pour composer la page N.
  const [site, officials, updatedAt] = await Promise.all([
    searchSiteTournaments(query, now),
    official ? searchOfficialEvents(official, query.near ? undefined : page * DIRECTORY_PAGE_SIZE) : null,
    officialUpdatedAt(),
  ]);
  const entries = sortEntries([...site, ...(officials?.rows ?? []).map((row) => ({ source: "official" as const, ...row }))], sort);
  return {
    total: site.length + (officials?.total ?? 0),
    page,
    pageSize: DIRECTORY_PAGE_SIZE,
    entries: entries.slice((page - 1) * DIRECTORY_PAGE_SIZE, page * DIRECTORY_PAGE_SIZE),
    officialUpdatedAt: updatedAt,
  };
}

function placeItem(entry: DirectoryEntry): MapPlaceItem {
  const common = { name: entry.name, startsAt: entry.startsAt, timeZone: entry.timeZone };
  return entry.source === "site" ? { ...common, source: "site", id: entry.id } : { ...common, source: "official", url: entry.registrationUrl };
}

/** Regroupe les tournois triés par date en lieux (même emplacement à 5 décimales). */
export function groupPlaces(entries: DirectoryEntry[], limit = DIRECTORY_MAP_PLACES): MapPlace[] {
  const places = new Map<string, MapPlace>();
  for (const entry of entries) {
    if (entry.lat === null || entry.lng === null) continue;
    const key = `${entry.lat.toFixed(5)}:${entry.lng.toFixed(5)}`;
    let place = places.get(key);
    if (!place) {
      if (places.size >= limit) continue;
      place = { lat: entry.lat, lng: entry.lng, total: 0, verified: false, items: [] };
      places.set(key, place);
    }
    place.total += 1;
    place.verified ||= isVerified(entry);
    if (place.items.length < PLACE_PREVIEW) place.items.push(placeItem(entry));
  }
  return [...places.values()];
}

/** Vue carte : tous les lieux correspondant aux filtres, avec leurs prochains tournois. */
export async function searchDirectoryMap(query: DirectoryQuery, now = new Date()): Promise<DirectoryMapResult> {
  const official = officialQueryFor(query, now);
  const [site, officials, updatedAt] = await Promise.all([
    searchSiteTournaments(query, now),
    official ? searchOfficialEvents(official) : null,
    officialUpdatedAt(),
  ]);
  const entries = sortEntries([...site, ...(officials?.rows ?? []).map((row) => ({ source: "official" as const, ...row }))], "date");
  return { total: entries.length, places: groupPlaces(entries), officialUpdatedAt: updatedAt };
}

export type DirectoryFacets = { countries: string[]; regions: string[]; cities: { key: string; name: string }[] };

/** Choix des filtres de lieu, limités aux tournois listés et au niveau supérieur choisi. */
export async function directoryFacets(country: string | undefined, region: string | undefined, now = new Date()): Promise<DirectoryFacets> {
  const base = listedWhere(now);
  const [countries, official] = await Promise.all([
    prisma.tournament.findMany({ where: base, distinct: ["country"], select: { country: true } }),
    officialCountries(listedSince(now)),
  ]);
  // Régions et villes : seulement les tournois du site (la source officielle ne les donne pas).
  const regions = country
    ? await prisma.tournament.findMany({
        where: { AND: [base, { country, region: { not: null } }] },
        distinct: ["region"],
        select: { region: true },
        orderBy: { region: "asc" },
      })
    : [];
  const cities = country
    ? await prisma.tournament.findMany({
        where: { AND: [base, { country }, region ? { region } : {}] },
        distinct: ["cityKey"],
        select: { cityKey: true, city: true },
        orderBy: { cityKey: "asc" },
      })
    : [];
  return {
    countries: [...new Set([...countries.flatMap((row) => (row.country ? [row.country] : [])), ...official])].sort(),
    regions: regions.flatMap((row) => (row.region ? [row.region] : [])),
    cities: cities.flatMap((row) => (row.cityKey && row.city ? [{ key: row.cityKey, name: row.city }] : [])),
  };
}

/** Tournoi public complet, ou null (inexistant ou privé : même réponse « introuvable »). */
export async function findPublicTournament(id: string) {
  const t = await loadTournament(prisma, id);
  return t && t.visibility === "public" ? t : null;
}

/** Tournois publics d'une boutique : à venir, et les 10 derniers terminés. */
export async function shopTournaments(shopId: string, now = new Date()) {
  const [upcoming, past] = await Promise.all([
    prisma.tournament.findMany({
      where: { AND: [listedWhere(now), { shopId }] },
      select: summarySelect,
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: 50,
    }),
    prisma.tournament.findMany({
      where: { visibility: "public", shopId, status: "termine" },
      select: { id: true },
      orderBy: [{ startsAt: "desc" }, { updatedAt: "desc" }],
      take: 10,
    }),
  ]);
  // Le champion dépend du classement complet (sans top cut, c'est le premier du suisse).
  const results = await Promise.all(past.map((row) => loadTournament(prisma, row.id)));
  return {
    upcoming: upcoming.map((row) => buildPublicSummary(row)),
    past: results.flatMap((t) => {
      if (!t) return [];
      const view = buildPublicView(t);
      return [{ ...buildPublicSummary(t), championName: view.championName, playerCount: view.standings?.length ?? 0 }];
    }),
  };
}
