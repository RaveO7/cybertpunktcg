/** Bloc Vercel Analytics : jeton absent, erreur de l'API, réponse valide (fetch simulé, aucun accès réseau). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reportError = vi.hoisted(() => vi.fn());
vi.mock("../../src/lib/monitoring", () => ({ reportError }));
import { periodEnding } from "../../src/lib/admin-stats/period";
import { speedInsightsUrl, vercelStats } from "../../src/lib/admin-stats/vercel";

const now = new Date("2026-12-05T10:00:00Z");
const ENV = ["VERCEL_ANALYTICS_TOKEN", "VERCEL_ANALYTICS_PROJECT_ID", "VERCEL_ANALYTICS_TEAM_SLUG"] as const;

beforeEach(() => {
  reportError.mockClear();
  vi.stubEnv("VERCEL_ANALYTICS_TOKEN", "secret-token");
  vi.stubEnv("VERCEL_ANALYTICS_PROJECT_ID", "prj_test");
  vi.stubEnv("VERCEL_ANALYTICS_TEAM_SLUG", "equipe-test");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("speedInsightsUrl", () => {
  it("pointe vers le tableau de bord de l'équipe, null sans équipe", () => {
    expect(speedInsightsUrl()).toBe("https://vercel.com/equipe-test/cybertpunktcg/speed-insights");
    vi.stubEnv("VERCEL_ANALYTICS_TEAM_SLUG", "");
    expect(speedInsightsUrl()).toBeNull();
  });
});

describe("vercelStats", () => {
  it("sans jeton : non configuré, sans appel réseau", async () => {
    for (const key of ENV) vi.stubEnv(key, "");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(await vercelStats(periodEnding(7, now))).toEqual({ status: "unconfigured" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("erreur de l'API : bloc en erreur, signalée", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ error: "forbidden" }, 403));
    expect(await vercelStats(periodEnding(7, now))).toEqual({ status: "error" });
    expect(reportError).toHaveBeenCalledOnce();
  });

  it("réponse valide : totaux et pages, « Others » écarté, fenêtre ramenée à 30 jours", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/count")) return json({ data: { visitors: 37, pageviews: 334 } });
      return json({
        data: [
          { route: "Others", visitors: 33, pageviews: 198 },
          { route: "/[locale]/cards", visitors: 9, pageviews: 34 },
        ],
      });
    });
    const result = await vercelStats(periodEnding(90, now));
    expect(result).toEqual({
      status: "ok",
      since: "2026-11-05T10:00:00.000Z",
      views: 334,
      visitors: 37,
      routes: [{ key: "/[locale]/cards", views: 34, visitors: 9 }],
    });
    const [first] = fetchSpy.mock.calls;
    const url = new URL(String(first[0]));
    expect(url.searchParams.get("projectId")).toBe("prj_test");
    expect(url.searchParams.get("since")).toBe("2026-11-05T10:00:00.000Z");
    expect(url.searchParams.get("slug")).toBe("equipe-test");
    expect(new Headers(first[1]?.headers).get("authorization")).toBe("Bearer secret-token");
  });
});
