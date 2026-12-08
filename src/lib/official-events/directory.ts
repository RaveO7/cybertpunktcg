// Tournois officiels dans l'annuaire (cf. specs/tournaments/discovery) : lecture filtrée des
// tournois importés. La fusion avec les tournois du site se fait dans src/lib/tournament/directory.ts.

import type { Prisma } from "@prisma/client";
import { boundingBox, haversineKm, roundDistanceKm, type Point } from "@/lib/geo/distance";
import { prisma } from "@/lib/prisma";
import { kindNameVariants, type EventKind } from "@/lib/tournament/event-kind";
import type { OfficialFormat, OfficialStatus } from "./mapping";

export type OfficialTournamentSummary = {
  id: string;
  name: string;
  status: OfficialStatus;
  startsAt: string;
  timeZone: string;
  storeId: string;
  storeName: string;
  address: string;
  /** Site ou réseau de la boutique (source), https. */
  storeWebsite: string | null;
  /** Identifiant Google Maps de la boutique. */
  placeId: string | null;
  country: string;
  lat: number;
  lng: number;
  format: OfficialFormat | null;
  /** null = prix non communiqué par la source. */
  entryFee: number | null;
  currency: string | null;
  playerCap: number | null;
  registrationUrl: string;
  distanceKm: number | null;
};

export type OfficialQuery = {
  /** Seuls les tournois qui commencent après cet instant sont listés. */
  listedAfter: Date;
  country?: string;
  near?: Point & { radiusKm: number };
  from?: Date;
  to?: Date;
  price?: "free" | "paid";
  openOnly?: boolean;
  game?: OfficialFormat;
  kind?: EventKind;
};

/** Plafond de lignes lues pour une recherche par point ou pour la carte. */
const SCAN_LIMIT = 20_000;

const select = {
  id: true,
  name: true,
  status: true,
  startsAt: true,
  timeZone: true,
  format: true,
  entryFee: true,
  currency: true,
  playerCap: true,
  registrationUrl: true,
  store: { select: { id: true, name: true, address: true, country: true, lat: true, lng: true, website: true, placeId: true } },
} satisfies Prisma.OfficialEventSelect;

type Row = Prisma.OfficialEventGetPayload<{ select: typeof select }>;

function buildWhere(query: OfficialQuery): Prisma.OfficialEventWhereInput {
  const and: Prisma.OfficialEventWhereInput[] = [{ startsAt: { gt: query.listedAfter } }];
  if (query.from) and.push({ startsAt: { gte: query.from } });
  if (query.to) and.push({ startsAt: { lt: query.to } });
  // Prix inconnu (null) : ni gratuit ni payant.
  if (query.price === "free") and.push({ entryFee: 0 });
  if (query.price === "paid") and.push({ entryFee: { gt: 0 } });
  if (query.openOnly) and.push({ status: "open" });
  if (query.game) and.push({ format: query.game });
  if (query.kind) and.push({ OR: kindNameVariants(query.kind).map((variant) => ({ name: { contains: variant } })) });
  const store: Prisma.OfficialStoreWhereInput = {};
  if (query.country) store.country = query.country;
  if (query.near) {
    const box = boundingBox(query.near, query.near.radiusKm);
    store.lat = { gte: box.minLat, lte: box.maxLat };
    store.lng = { gte: box.minLng, lte: box.maxLng };
  }
  if (Object.keys(store).length) and.push({ store });
  return { AND: and };
}

function toSummary(row: Row, distanceKm: number | null): OfficialTournamentSummary {
  return {
    id: row.id,
    name: row.name,
    status: row.status as OfficialStatus,
    startsAt: row.startsAt.toISOString(),
    timeZone: row.timeZone,
    storeId: row.store.id,
    storeName: row.store.name,
    address: row.store.address,
    storeWebsite: row.store.website,
    placeId: row.store.placeId,
    country: row.store.country,
    lat: row.store.lat,
    lng: row.store.lng,
    format: row.format as OfficialFormat | null,
    entryFee: row.entryFee,
    currency: row.currency,
    playerCap: row.playerCap,
    registrationUrl: row.registrationUrl,
    distanceKm,
  };
}

/**
 * Tournois officiels correspondant aux filtres, triés par date. `take` limite la lecture aux
 * premiers (tri par date sans point) ; `total` compte toujours tous les résultats.
 */
export async function searchOfficialEvents(query: OfficialQuery, take?: number): Promise<{ rows: OfficialTournamentSummary[]; total: number }> {
  const where = buildWhere(query);
  const orderBy: Prisma.OfficialEventOrderByWithRelationInput[] = [{ startsAt: "asc" }, { id: "asc" }];
  const near = query.near;
  if (!near && take !== undefined) {
    const [rows, total] = await Promise.all([
      prisma.officialEvent.findMany({ where, select, orderBy, take }),
      prisma.officialEvent.count({ where }),
    ]);
    return { rows: rows.map((row) => toSummary(row, null)), total };
  }
  const rows = await prisma.officialEvent.findMany({ where, select, orderBy, take: SCAN_LIMIT });
  const summaries = rows.flatMap((row) => {
    if (!near) return [toSummary(row, null)];
    const distance = haversineKm(near, row.store);
    return distance > near.radiusKm ? [] : [toSummary(row, roundDistanceKm(distance))];
  });
  return { rows: summaries, total: summaries.length };
}

/** Prochains tournois officiels d'une boutique (fenêtre de la boutique dans l'annuaire). */
export async function officialStoreEvents(storeId: string, listedAfter: Date, take = 8) {
  const rows = await prisma.officialEvent.findMany({
    where: { storeId, startsAt: { gt: listedAfter } },
    select,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take,
  });
  return rows.map((row) => toSummary(row, null));
}

/** Pays ayant des tournois officiels listés. */
export async function officialCountries(listedAfter: Date) {
  const rows = await prisma.officialStore.findMany({
    // « XX » : pays inconnu de la source, sans libellé à proposer.
    where: { country: { not: "XX" }, events: { some: { startsAt: { gt: listedAfter } } } },
    distinct: ["country"],
    select: { country: true },
  });
  return rows.map((row) => row.country);
}
