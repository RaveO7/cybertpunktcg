// Import quotidien des boutiques et tournois officiels (cf. specs/tournaments/official-import).
// Tout est lu sur le réseau AVANT d'ouvrir la transaction, qui ne fait qu'écrire.

import type { PrismaClient } from "@prisma/client";
import { isTruncated, planStoreChanges, toEventRow, toStoreRow, type EventRow, type StoreRow } from "./mapping";
import { fetchSourceEvents, fetchSourceStores, type SourceDeps } from "./source";

export const OFFICIAL_IMPORT_JOB = "import-official-events";
const CONCURRENCY = 20;
const CHUNK = 1000;

export type OfficialImportResult =
  | { status: "imported"; stores: number; events: number; failedStores: number }
  | { status: "failed"; reason: string };

function chunks<T>(items: T[]) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

/** Lit les tournois de chaque boutique, `concurrency` requêtes à la fois. */
async function readEvents(deps: SourceDeps, stores: StoreRow[], concurrency: number) {
  const events = new Map<string, EventRow>();
  const okStoreIds: string[] = [];
  let next = 0;
  const worker = async () => {
    while (next < stores.length) {
      const store = stores[next++];
      const result = await fetchSourceEvents(deps, store.id);
      if (result.status === "error") continue;
      okStoreIds.push(store.id);
      for (const event of result.value) {
        const row = toEventRow(event, store);
        // Deux boutiques d'une même organisation Melee renvoient les mêmes tournois : on les garde une fois.
        if (row && !events.has(row.id)) events.set(row.id, row);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, stores.length) }, worker));
  return { events: [...events.values()], okStoreIds };
}

export async function importOfficialEvents(
  db: PrismaClient,
  deps: SourceDeps,
  concurrency = CONCURRENCY,
): Promise<OfficialImportResult> {
  const source = await fetchSourceStores(deps);
  if (source.status === "error") return { status: "failed", reason: `boutiques : ${source.reason}` };
  const incoming = [...new Map(source.value.map((store) => [store.id, toStoreRow(store)])).values()];
  const existing = await db.officialStore.findMany({ select: { id: true, name: true, address: true, country: true, lat: true, lng: true, website: true, placeId: true } });
  if (isTruncated(existing.length, incoming.length)) {
    return { status: "failed", reason: `liste tronquée : ${incoming.length} boutiques pour ${existing.length} connues` };
  }

  const { events, okStoreIds } = await readEvents(deps, incoming, concurrency);
  const failedStores = incoming.length - okStoreIds.length;
  if (failedStores > incoming.length / 2) {
    return { status: "failed", reason: `tournois illisibles pour ${failedStores} boutiques sur ${incoming.length}` };
  }

  const plan = planStoreChanges(existing, incoming);
  const eventIds = events.map((row) => row.id);
  await db.$transaction(
    async (tx) => {
      for (const ids of chunks(plan.removeIds)) await tx.officialStore.deleteMany({ where: { id: { in: ids } } });
      for (const rows of chunks(plan.create)) await tx.officialStore.createMany({ data: rows });
      for (const { id, ...data } of plan.update) await tx.officialStore.update({ where: { id }, data });
      // Boutique en échec : ses tournois de la veille restent, sauf ceux qu'une autre boutique renvoie.
      for (const ids of chunks(okStoreIds)) await tx.officialEvent.deleteMany({ where: { storeId: { in: ids } } });
      for (const ids of chunks(eventIds)) await tx.officialEvent.deleteMany({ where: { id: { in: ids } } });
      for (const rows of chunks(events)) await tx.officialEvent.createMany({ data: rows });
    },
    { maxWait: 10_000, timeout: 120_000 },
  );
  return { status: "imported", stores: incoming.length, events: events.length, failedStores };
}
