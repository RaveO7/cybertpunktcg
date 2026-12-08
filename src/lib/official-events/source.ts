// Lecture de l'API (non documentée) qui alimente le localisateur officiel cyberpunktcg.com :
// netdeck.gg, tournois issus de Melee. Aucune donnée d'utilisateur n'y est envoyée.
// Chaque élément est validé à part : un élément illisible est ignoré sans faire échouer le reste.

import { z } from "zod";

const API_BASE = "https://api.netdeck.gg/api/cyberpunk/retailers/stores";
/** Centre (0, 0) et rayon de 13 000 miles : toute la Terre en un seul appel. */
const WORLD_QUERY = "lat=0&lng=0&radius=13000";
const TIMEOUT_MS = 15_000;

export const sourceStoreSchema = z.object({
  id: z.string().min(1).max(64),
  storeName: z.string().trim().min(1).max(200),
  addressFormatted: z.string().trim().min(1).max(300),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  country: z.string().regex(/^[A-Z]{2}$/),
  /** Lien libre saisi par la boutique (site ou réseau), nettoyé par toStoreRow. */
  socialWebsite: z.string().max(500).nullish().catch(null),
  /** Identifiant Google Maps du lieu ; illisible : ignoré sans écarter la boutique. */
  placeId: z.string().regex(/^[\w-]{10,300}$/).nullish().catch(null),
});

export const sourceEventSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(200),
  startsAt: z.iso.datetime({ offset: true }),
  timeZone: z.string().min(1).max(64),
  format: z.string().nullable(),
  entryFee: z.number().nonnegative().nullable(),
  playerCap: z.number().int().positive().nullable(),
  statusName: z.string(),
  registrationUrl: z.string().max(300),
});

export type SourceStore = z.output<typeof sourceStoreSchema>;
export type SourceEvent = z.output<typeof sourceEventSchema>;

const storesResponseSchema = z.object({ stores: z.array(z.unknown()) });
const eventsResponseSchema = z.object({ events: z.array(z.unknown()) });

export type SourceResult<T> = { status: "ok"; value: T } | { status: "error"; reason: string };

export type SourceDeps = { fetch: typeof fetch; userAgent: string };

async function fetchJson(deps: SourceDeps, url: string): Promise<SourceResult<unknown>> {
  try {
    const response = await deps.fetch(url, {
      headers: { accept: "application/json", "user-agent": deps.userAgent },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return { status: "error", reason: `HTTP ${response.status}` };
    return { status: "ok", value: await response.json() };
  } catch (error) {
    return { status: "error", reason: error instanceof Error ? error.message : String(error) };
  }
}

function keepValid<T>(schema: z.ZodType<T>, items: unknown[]): T[] {
  return items.flatMap((item) => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

export async function fetchSourceStores(deps: SourceDeps): Promise<SourceResult<SourceStore[]>> {
  const json = await fetchJson(deps, `${API_BASE}?${WORLD_QUERY}`);
  if (json.status === "error") return json;
  const parsed = storesResponseSchema.safeParse(json.value);
  if (!parsed.success) return { status: "error", reason: "réponse des boutiques illisible" };
  return { status: "ok", value: keepValid(sourceStoreSchema, parsed.data.stores) };
}

export async function fetchSourceEvents(deps: SourceDeps, storeId: string): Promise<SourceResult<SourceEvent[]>> {
  const json = await fetchJson(deps, `${API_BASE}/${encodeURIComponent(storeId)}/events`);
  if (json.status === "error") return json;
  const parsed = eventsResponseSchema.safeParse(json.value);
  if (!parsed.success) return { status: "error", reason: "réponse des tournois illisible" };
  return { status: "ok", value: keepValid(sourceEventSchema, parsed.data.events) };
}
