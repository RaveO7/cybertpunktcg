import { z } from "zod";
import { reportError } from "../monitoring";
import type { Period } from "./period";

// Lecture de Vercel Web Analytics par son API de requête (https://vercel.com/docs/analytics/web-analytics-api).
// Le plan Hobby ne garde que 30 jours : une période plus longue est ramenée aux 30 derniers jours.
const API = "https://api.vercel.com/v1/query/web-analytics/visits";
export const VERCEL_WINDOW_DAYS = 30;
const TOP = 10;
const PROJECT_NAME = "cybertpunktcg";

/** Équipe Vercel (nom court) : lue côté serveur seulement, jamais copiée dans le JavaScript public. */
const teamSlug = () => process.env.VERCEL_ANALYTICS_TEAM_SLUG || null;

/** Page Speed Insights du projet (pas d'API publique : lien vers le tableau de bord), null sans équipe configurée. */
export function speedInsightsUrl() {
  const slug = teamSlug();
  return slug ? `https://vercel.com/${slug}/${PROJECT_NAME}/speed-insights` : null;
}

const countSchema = z.object({ data: z.object({ visitors: z.number(), pageviews: z.number() }) });
const routesSchema = z.object({
  data: z.array(z.object({ route: z.string().nullable(), visitors: z.number(), pageviews: z.number() })),
});

export type VercelStats =
  | { status: "unconfigured" }
  | { status: "error" }
  | {
      status: "ok";
      since: string;
      views: number;
      visitors: number;
      routes: { key: string; views: number; visitors: number }[];
    };

async function query<S extends z.ZodType>(path: string, params: Record<string, string>, token: string, schema: S) {
  const response = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, {
    headers: { authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Vercel Web Analytics ${path} : HTTP ${response.status}`);
  return schema.parse(await response.json());
}

export async function vercelStats(period: Period): Promise<VercelStats> {
  const token = process.env.VERCEL_ANALYTICS_TOKEN;
  const projectId = process.env.VERCEL_ANALYTICS_PROJECT_ID;
  const slug = teamSlug();
  if (!token || !projectId || !slug) return { status: "unconfigured" };

  const windowStart = new Date(period.end.getTime() - VERCEL_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const since = (period.start > windowStart ? period.start : windowStart).toISOString();
  const params = { projectId, slug, since, until: period.end.toISOString() };
  try {
    const [totals, routes] = await Promise.all([
      query("count", params, token, countSchema),
      query("aggregate", { ...params, by: "route", limit: String(TOP) }, token, routesSchema),
    ]);
    return {
      status: "ok",
      since,
      views: totals.data.pageviews,
      visitors: totals.data.visitors,
      // « Others » regroupe ce qui dépasse la limite : sans intérêt dans un classement.
      routes: routes.data.flatMap(({ route, pageviews, visitors }) =>
        route === null || route === "Others" ? [] : [{ key: route, views: pageviews, visitors }],
      ),
    };
  } catch (error) {
    await reportError("vercel-analytics", error);
    return { status: "error" };
  }
}
