/**
 * Lecture de cyberpunk-tcg-sim.online : robots.txt respecté (redirections comprises), plan du site,
 * échecs typés (aucun réseau). Cf. specs/decks/meta.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { classifyMetaUrl, createMetaSource, isPathAllowed, parseRobots, parseSitemap } from "../../src/lib/meta-decks/source";

const ROBOTS = `# commentaire
User-agent: GPTBot
User-agent: Claude-User
Disallow: /

User-agent: *
Content-Signal: search=yes,ai-train=no
Allow: /
Disallow: /api/
Disallow: /dashboard

Sitemap: https://cyberpunk-tcg-sim.online/meta/sitemap.xml
`;

const SITEMAP = `<?xml version="1.0"?><urlset>
<url><loc>https://cyberpunk-tcg-sim.online/meta/weekly-meta-2026-w47</loc><lastmod>2026-11-23</lastmod></url>
<url><loc>https://cyberpunk-tcg-sim.online/meta/weekly-meta-2026-w48</loc><lastmod>2026-11-30</lastmod></url>
<url><loc>https://cyberpunk-tcg-sim.online/meta/night-city-open</loc><lastmod>2026-11-28</lastmod></url>
<url><loc>https://cyberpunk-tcg-sim.online/meta</loc></url>
<url><loc>https://ailleurs.example.com/meta/x</loc></url>
</urlset>`;

type Route = { status?: number; body?: string; location?: string };

function fakeSite(routes: Record<string, Route>) {
  const calls: string[] = [];
  const sleeps: number[] = [];
  const fetch = (async (url: string | URL | Request) => {
    calls.push(String(url));
    const route = routes[new URL(String(url)).pathname];
    if (!route) return new Response("", { status: 404 });
    return new Response(route.body ?? "", { status: route.status ?? 200, headers: route.location ? { location: route.location } : {} });
  }) as typeof globalThis.fetch;
  const sleep = async (ms: number) => {
    sleeps.push(ms);
  };
  return { calls, sleeps, source: createMetaSource({ fetch, userAgent: "test", sleep }) };
}

describe("robots.txt", () => {
  it("ne retient que le groupe *", () => {
    const robots = parseRobots(ROBOTS);
    assert.equal(isPathAllowed("/meta/weekly-meta-2026-w48", robots), true);
    assert.equal(isPathAllowed("/api/decks", robots), false);
    assert.equal(isPathAllowed("/dashboard/x", robots), false);
  });

  it("jokers, fin de chemin, règle la plus longue et Crawl-delay", () => {
    const robots = parseRobots("User-agent: *\nDisallow: /*.json$\nDisallow: /meta/\nAllow: /meta/weekly-\nCrawl-delay: 5\n");
    assert.equal(isPathAllowed("/meta/data.json", robots), false);
    assert.equal(isPathAllowed("/meta/data.json.html", robots), false);
    assert.equal(isPathAllowed("/x/data.json?x", robots), true);
    assert.equal(isPathAllowed("/meta/weekly-meta-2026-w48", robots), true);
    assert.equal(isPathAllowed("/meta/night-city-open", robots), false);
    assert.equal(robots.crawlDelayMs, 5000);
  });
});

describe("plan du site", () => {
  it("garde les pages /meta/<slug> du site, ignore le reste", () => {
    assert.equal(classifyMetaUrl("https://cyberpunk-tcg-sim.online/meta/night-city-open/")?.slug, "night-city-open");
    assert.equal(classifyMetaUrl("https://cyberpunk-tcg-sim.online/meta"), null);
    assert.equal(classifyMetaUrl("https://cyberpunk-tcg-sim.online/meta/sitemap.xml"), null);
    assert.equal(classifyMetaUrl("https://ailleurs.example.com/meta/x"), null);
    assert.equal(classifyMetaUrl("pas une url"), null);
    assert.equal(parseSitemap(SITEMAP).pages.length, 5);
  });

  it("liste les pages, la plus récente en premier", async () => {
    const { source } = fakeSite({ "/robots.txt": { body: ROBOTS }, "/meta/sitemap.xml": { body: SITEMAP } });
    const pages = await source.listPages();
    assert.deepEqual(pages.status === "ok" && pages.value.map((page) => page.slug), ["weekly-meta-2026-w48", "night-city-open", "weekly-meta-2026-w47"]);
  });

  it("Crawl-delay plus long qu'une seconde : respecté entre deux requêtes", async () => {
    const { source, sleeps } = fakeSite({ "/robots.txt": { body: "User-agent: *\nCrawl-delay: 3\n" }, "/meta/sitemap.xml": { body: SITEMAP } });
    await source.listPages();
    assert.ok(sleeps.some((ms) => ms > 2000));
  });
});

describe("échecs et redirections", () => {
  it("site qui refuse : échec typé, sans exception", async () => {
    const { source } = fakeSite({ "/robots.txt": { body: ROBOTS }, "/meta/sitemap.xml": { status: 403 } });
    assert.equal((await source.listPages()).status, "error");
  });

  it("page retirée (404) : « gone », distincte d'un refus", async () => {
    const { source } = fakeSite({ "/robots.txt": { body: ROBOTS } });
    assert.equal((await source.fetchPage("https://cyberpunk-tcg-sim.online/meta/disparue")).status, "gone");
  });

  it("chemin interdit par robots.txt : jamais demandé", async () => {
    const { source, calls } = fakeSite({ "/robots.txt": { body: "User-agent: *\nDisallow: /meta/" } });
    const page = await source.fetchPage("https://cyberpunk-tcg-sim.online/meta/weekly-meta-2026-w48");
    assert.equal(page.status, "error");
    assert.deepEqual(calls, ["https://cyberpunk-tcg-sim.online/robots.txt"]);
  });

  it("redirection suivie seulement vers un chemin permis du même site", async () => {
    const { source, calls } = fakeSite({
      "/robots.txt": { body: ROBOTS },
      "/meta/ancien": { status: 301, location: "/meta/nouveau" },
      "/meta/nouveau": { body: "<html>ok</html>" },
      "/meta/vers-api": { status: 302, location: "/api/secret" },
      "/meta/ailleurs": { status: 302, location: "https://ailleurs.example.com/x" },
    });
    assert.deepEqual(await source.fetchPage("https://cyberpunk-tcg-sim.online/meta/ancien"), { status: "ok", value: "<html>ok</html>" });
    assert.equal((await source.fetchPage("https://cyberpunk-tcg-sim.online/meta/vers-api")).status, "error");
    assert.equal((await source.fetchPage("https://cyberpunk-tcg-sim.online/meta/ailleurs")).status, "error");
    assert.ok(!calls.some((url) => url.includes("/api/") || url.includes("ailleurs.example.com")));
  });
});
