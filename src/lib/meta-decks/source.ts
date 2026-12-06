// Lecture de cyberpunk-tcg-sim.online et de lesjoueursdudimanche.fr (decks méta, cf. specs/decks/meta). Le robot de l'application
// s'identifie honnêtement (APP_USER_AGENT) et ne demande que les chemins permis par le groupe
// « User-agent: * » du robots.txt. Un refus du site est un échec, jamais un obstacle à contourner.

export const META_SITE = "https://cyberpunk-tcg-sim.online";
const SITEMAP_URL = `${META_SITE}/meta/sitemap.xml`;
const TIMEOUT_MS = 20_000;
/** Écart minimal entre deux requêtes vers le site (allongé par un Crawl-delay plus grand). */
export const REQUEST_GAP_MS = 1_000;
const MAX_REDIRECTS = 3;

export type SourceResult<T> = { status: "ok"; value: T } | { status: "error"; reason: string };

/** Page absente (404, 410) : distinguée d'un refus, elle n'empêche pas d'importer les autres. */
export type PageResult = SourceResult<string> | { status: "gone"; reason: string };

export type MetaSourceDeps = { fetch: typeof fetch; userAgent: string; sleep: (ms: number) => Promise<void> };

export type MetaPageRef = { slug: string; url: string; lastModified: string | null };

export type RobotsRules = { rules: { allow: boolean; pattern: string }[]; crawlDelayMs: number | null };

/** Règles du groupe « User-agent: * » (les groupes propres à d'autres robots ne nous concernent pas). */
export function parseRobots(robots: string): RobotsRules {
  const result: RobotsRules = { rules: [], crawlDelayMs: null };
  let agents: string[] = [];
  let inRules = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const match = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!match) continue;
    const field = match[1].toLowerCase();
    const value = match[2].trim();
    if (field === "user-agent") {
      // Une ligne User-agent après des règles ouvre un nouveau groupe.
      if (inRules) agents = [];
      inRules = false;
      agents.push(value);
      continue;
    }
    if (field !== "allow" && field !== "disallow" && field !== "crawl-delay") continue;
    inRules = true;
    if (!agents.includes("*")) continue;
    if (field === "crawl-delay") {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds > 0) result.crawlDelayMs = seconds * 1000;
    } else if (value) {
      result.rules.push({ allow: field === "allow", pattern: value });
    }
  }
  return result;
}

/** Motif robots.txt : préfixe, « * » pour n'importe quelle suite, « $ » final pour la fin du chemin. */
function patternMatches(pattern: string, path: string) {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`).test(path);
}

/** Règle la plus longue qui s'applique ; à longueur égale, Allow l'emporte (RFC 9309). */
export function isPathAllowed(path: string, robots: RobotsRules) {
  let best: { allow: boolean; length: number } | null = null;
  for (const rule of robots.rules) {
    if (!patternMatches(rule.pattern, path)) continue;
    const length = rule.pattern.length;
    if (!best || length > best.length || (length === best.length && rule.allow)) best = { allow: rule.allow, length };
  }
  return best?.allow ?? true;
}

/** Page méta d'après son URL (`/meta/<slug>`) ; son type (hebdo, tournoi, saison) est lu dans la page. */
export function classifyMetaUrl(url: string): Omit<MetaPageRef, "lastModified"> | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // URL illisible dans le plan du site : simplement ignorée.
    return null;
  }
  if (parsed.origin !== META_SITE) return null;
  const match = parsed.pathname.replace(/\/+$/, "").match(/^\/meta\/([a-z0-9][a-z0-9-]{0,150})$/i);
  if (!match) return null;
  const slug = match[1].toLowerCase();
  return { slug, url: `${META_SITE}/meta/${slug}` };
}

/** Entrées <url> d'un plan du site (et sous-plans d'un index de plans). */
export function parseSitemap(xml: string): { pages: { loc: string; lastModified: string | null }[]; sitemaps: string[] } {
  const pick = (block: string, tag: string) => block.match(new RegExp(`<${tag}>\\s*([^<]+?)\\s*</${tag}>`))?.[1] ?? null;
  const pages = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].flatMap(([, block]) => {
    const loc = pick(block, "loc");
    return loc ? [{ loc: decodeXml(loc), lastModified: pick(block, "lastmod") }] : [];
  });
  const sitemaps = [...xml.matchAll(/<sitemap>([\s\S]*?)<\/sitemap>/g)].flatMap(([, block]) => {
    const loc = pick(block, "loc");
    return loc ? [decodeXml(loc)] : [];
  });
  return { pages, sitemaps };
}

const decodeXml = (value: string) => value.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/**
 * Lecteur poli : robots.txt lu une fois, chemins interdits jamais demandés (redirections comprises),
 * une seconde au moins entre deux requêtes. `site` : origine lue (cyberpunk-tcg-sim.online, ou LJD pour
 * `fetchPage` seul, `listPages` étant propre au plan du site du simulateur).
 */
export function createMetaSource(deps: MetaSourceDeps, site = META_SITE) {
  let robots: RobotsRules | null = null;
  let lastRequestAt = 0;

  async function request(url: string, accept: string): Promise<SourceResult<Response>> {
    const gap = Math.max(REQUEST_GAP_MS, robots?.crawlDelayMs ?? 0);
    const wait = lastRequestAt + gap - Date.now();
    if (wait > 0) await deps.sleep(wait);
    lastRequestAt = Date.now();
    try {
      const response = await deps.fetch(url, {
        headers: { accept, "user-agent": deps.userAgent },
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return { status: "ok", value: response };
    } catch (error) {
      return { status: "error", reason: error instanceof Error ? error.message : String(error) };
    }
  }

  async function permission(url: string): Promise<SourceResult<true>> {
    if (new URL(url).origin !== site) return { status: "error", reason: `redirection hors du site : ${url}` };
    if (!robots) {
      const response = await request(`${site}/robots.txt`, "text/plain");
      if (response.status === "error") return response;
      if (!response.value.ok) return { status: "error", reason: `HTTP ${response.value.status} sur robots.txt` };
      robots = parseRobots(await response.value.text());
    }
    const path = new URL(url).pathname;
    return isPathAllowed(path, robots) ? { status: "ok", value: true } : { status: "error", reason: `chemin interdit par robots.txt : ${path}` };
  }

  /** Requête permise par robots.txt ; une redirection n'est suivie que vers un chemin permis du même site. */
  async function fetchAllowed(url: string, accept: string): Promise<PageResult> {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const allowed = await permission(current);
      if (allowed.status === "error") return allowed;
      const response = await request(current, accept);
      if (response.status === "error") return response;
      const { status, headers } = response.value;
      const location = headers.get("location");
      if (status >= 300 && status < 400 && location) {
        current = new URL(location, current).toString();
        continue;
      }
      if (status === 404 || status === 410) return { status: "gone", reason: `HTTP ${status} sur ${current}` };
      if (!response.value.ok) return { status: "error", reason: `HTTP ${status} sur ${current}` };
      return { status: "ok", value: await response.value.text() };
    }
    return { status: "error", reason: `trop de redirections depuis ${url}` };
  }

  /** Plan du site : une page absente y est une erreur comme une autre. */
  async function fetchXml(url: string): Promise<SourceResult<string>> {
    const result = await fetchAllowed(url, "application/xml");
    return result.status === "gone" ? { status: "error", reason: result.reason } : result;
  }

  return {
    /** Pages méta du plan du site, la plus récemment modifiée en premier. */
    async listPages(): Promise<SourceResult<MetaPageRef[]>> {
      const root = await fetchXml(SITEMAP_URL);
      if (root.status === "error") return root;
      const parsed = parseSitemap(root.value);
      const entries = [...parsed.pages];
      for (const child of parsed.sitemaps.filter((loc) => loc.startsWith(`${META_SITE}/meta/`))) {
        const xml = await fetchXml(child);
        if (xml.status === "error") return xml;
        entries.push(...parseSitemap(xml.value).pages);
      }
      const bySlug = new Map<string, MetaPageRef>();
      for (const entry of entries) {
        const ref = classifyMetaUrl(entry.loc);
        if (ref) bySlug.set(ref.slug, { ...ref, lastModified: entry.lastModified });
      }
      if (bySlug.size === 0) return { status: "error", reason: "plan du site sans page méta lisible" };
      return {
        status: "ok",
        value: [...bySlug.values()].sort((a, b) => (b.lastModified ?? "").localeCompare(a.lastModified ?? "")),
      };
    },
    fetchPage: (url: string) => fetchAllowed(url, "text/html"),
  };
}
