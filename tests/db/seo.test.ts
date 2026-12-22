/**
 * Référencement : sitemap (boutiques, tournois, cartes) et métadonnées des fiches publiques
 * (versions linguistiques, noindex d'un tournoi annulé, page introuvable).
 * Cf. openspec/changes/optimize-seo/specs/seo/{crawling,metadata}.
 * Travaille sur une COPIE de la base SQLite ; tout ce qui est créé est supprimé dans afterAll.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it, vi } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";
import { TITLE_MAX } from "../../src/lib/seo/metadata";
import type { OrganizerCommand } from "../../src/lib/api-schemas";
import type { Place } from "../../src/lib/geo/location";

// `unstable_cache` exige le contexte d'un serveur Next : catalogue et prix sont lus directement.
vi.mock("next/cache", async (original) => ({ ...(await original<typeof import("next/cache")>()), unstable_cache: <T>(fn: T) => fn }));

type Prisma = typeof import("../../src/lib/prisma").prisma;
type Commands = typeof import("../../src/lib/tournament/commands");

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const DAY = 24 * 60 * 60_000;
const SITE = "https://seo.example.com";
const LYON: Place = {
  venueName: "Arasaka Games",
  address: "12 Rue de la République",
  postalCode: "69002",
  city: "Lyon",
  region: "Auvergne-Rhône-Alpes",
  country: "FR",
  lat: 45.764,
  lng: 4.8357,
};

let db: Awaited<ReturnType<typeof openDatabaseCopy>> | null = null;
let prisma: Prisma;
let commands: Commands;
let sitemap: typeof import("../../src/lib/seo/sitemap");
let tournamentPages: typeof import("../../src/components/public-site/tournament-pages");
let shopPages: typeof import("../../src/components/public-site/shop-pages");
const userIds: string[] = [];
const tournamentIds: string[] = [];
const metaEventIds: string[] = [];
let ownerId: string;
let counter = 0;
const previousAppUrl = process.env.APP_URL;

function run(tournamentId: string, command: Record<string, unknown>) {
  return commands.runOrganizerCommand(tournamentId, ownerId, { ...command, clientActionId: `seo-${stamp}-${++counter}` } as OrganizerCommand);
}

async function tournament(options: { publicInDays?: number; cancel?: boolean; name?: string } = {}) {
  await prisma.rateLimit.deleteMany({ where: { key: `tournament-publish:${ownerId}` } });
  const created = await commands.createTournament(ownerId, { name: options.name ?? `SEO ${stamp} ${++counter}` });
  tournamentIds.push(created.id);
  if (options.publicInDays !== undefined) {
    await run(created.id, { type: "updateSettings", settings: { startsAt: new Date(Date.now() + options.publicInDays * DAY), place: LYON } });
    await run(created.id, { type: "setVisibility", public: true });
  }
  if (options.cancel) await run(created.id, { type: "cancel" });
  return created.id;
}

async function shop(slug: string, status: string) {
  const row = await prisma.shop.create({
    data: {
      ownerId,
      slug,
      name: `Boutique ${slug}`,
      status,
      address: LYON.address,
      postalCode: LYON.postalCode,
      city: LYON.city,
      cityKey: "lyon",
      region: LYON.region,
      country: LYON.country,
      lat: LYON.lat,
      lng: LYON.lng,
    },
  });
  return row.slug;
}

beforeAll(async () => {
  process.env.APP_URL = SITE;
  db = await openDatabaseCopy("cptcg-seo-");
  prisma = db.prisma;
  commands = await import("../../src/lib/tournament/commands");
  sitemap = await import("../../src/lib/seo/sitemap");
  tournamentPages = await import("../../src/components/public-site/tournament-pages");
  shopPages = await import("../../src/components/public-site/shop-pages");
  const auth = await import("../../src/lib/auth");
  const user = await auth.registerAccount({ email: `seo.owner.${stamp}@example.com`, password: "motdepasse-robuste", displayName: "SEO" });
  userIds.push(user.id);
  ownerId = user.id;
});

afterAll(async () => {
  if (previousAppUrl === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = previousAppUrl;
  try {
    if (prisma && metaEventIds.length) await prisma.metaEvent.deleteMany({ where: { id: { in: metaEventIds } } });
    if (prisma && tournamentIds.length) await prisma.tournament.deleteMany({ where: { id: { in: tournamentIds } } });
    // Supprimer le compte supprime aussi ses boutiques (cascade).
    if (prisma && userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    if (prisma) await prisma.rateLimit.deleteMany({ where: { key: { startsWith: "tournament-" } } });
  } finally {
    await db?.cleanup();
  }
});

describe("sitemap", () => {
  it("decks méta : dans chaque langue, datés par le classement le plus récent", async () => {
    const entries = await sitemap.buildSitemap();
    const meta = entries.find((entry) => entry.url === `${SITE}/en/decks/meta`);
    assert.ok(meta, "decks méta absents du sitemap");
    assert.deepEqual(meta.alternates?.languages, {
      fr: `${SITE}/fr/decks/meta`,
      en: `${SITE}/en/decks/meta`,
      de: `${SITE}/de/decks/meta`,
      es: `${SITE}/es/decks/meta`,
      it: `${SITE}/it/decks/meta`,
      "x-default": `${SITE}/en/decks/meta`,
    });
    const { _max } = await prisma.metaDeck.aggregate({ _max: { lastPlacedAt: true } });
    assert.equal(meta.lastModified?.valueOf(), _max.lastPlacedAt?.valueOf());
  });

  it("rapports méta : index et chaque rapport hors LJD, dans chaque langue, datés par leur import", async () => {
    const importedAt = new Date(Date.UTC(2031, 0, 3));
    const weekly = await prisma.metaEvent.create({
      data: { slug: `weekly-meta-2031-w01-${stamp}`, kind: "weekly", name: "Week 1", date: importedAt, sourceUrl: "https://example.com/w1", importedAt },
    });
    const ljd = await prisma.metaEvent.create({
      data: { slug: `ljd-${stamp}`, kind: "ljd", name: "LJD", date: importedAt, sourceUrl: "https://example.com/ljd", importedAt: new Date(Date.UTC(2031, 0, 4)) },
    });
    metaEventIds.push(weekly.id, ljd.id);

    const entries = await sitemap.buildSitemap();
    const report = entries.find((entry) => entry.url === `${SITE}/de/decks/meta/rapports/${weekly.slug}`);
    assert.ok(report, "rapport absent du sitemap");
    assert.equal(report.lastModified?.valueOf(), importedAt.valueOf());
    assert.equal(Object.keys(report.alternates?.languages ?? {}).length, 6);
    assert.ok(!entries.some((entry) => entry.url.includes(ljd.slug)), "le classement LJD n'a pas de page");
    const index = entries.find((entry) => entry.url === `${SITE}/fr/decks/meta/rapports`);
    assert.equal(index?.lastModified?.valueOf(), importedAt.valueOf(), "l'index est daté par le dernier import hors LJD");
  });

  it("liste les boutiques non refusées et les tournois publics non annulés, dans chaque langue", async () => {
    const pending = await shop(`seo-pending-${stamp}`, "pending");
    const rejected = await shop(`seo-rejected-${stamp}`, "rejected");
    const privateId = await tournament();
    const cancelledId = await tournament({ publicInDays: 5, cancel: true });
    const upcomingId = await tournament({ publicInDays: 10 });

    const entries = await sitemap.buildSitemap();
    const urls = new Set(entries.map((entry) => entry.url));

    assert.ok(urls.has(`${SITE}/fr/boutiques/${pending}`));
    assert.ok(urls.has(`${SITE}/en/shops/${pending}`));
    assert.ok(!urls.has(`${SITE}/fr/boutiques/${rejected}`));
    assert.ok(!urls.has(`${SITE}/fr/tournois/publics/${privateId}`));
    assert.ok(!urls.has(`${SITE}/fr/tournois/publics/${cancelledId}`));
    assert.ok(urls.has(`${SITE}/fr/tournois/publics/${upcomingId}`));

    const upcoming = entries.find((entry) => entry.url === `${SITE}/en/tournaments/${upcomingId}`);
    assert.deepEqual(upcoming?.alternates?.languages, {
      fr: `${SITE}/fr/tournois/publics/${upcomingId}`,
      en: `${SITE}/en/tournaments/${upcomingId}`,
      de: `${SITE}/de/turniere/${upcomingId}`,
      es: `${SITE}/es/torneos/${upcomingId}`,
      it: `${SITE}/it/tornei/${upcomingId}`,
      "x-default": `${SITE}/en/tournaments/${upcomingId}`,
    });
    assert.ok(upcoming?.lastModified instanceof Date);
  });

  it("accueil, liste des cartes, pages légales dans les cinq langues et fiches de carte hors scellés", async () => {
    const entries = await sitemap.buildSitemap();
    const byUrl = new Map(entries.map((entry) => [entry.url, entry]));
    for (const path of ["/fr", "/en", "/de", "/es", "/it", "/fr/cartes", "/en/cards", "/de/karten", "/es/cartas", "/it/carte"]) {
      assert.ok(byUrl.has(`${SITE}${path}`), path);
    }
    // Accueil et catalogue datés par la carte la plus récemment modifiée.
    const newestCard = Math.max(...entries.filter((entry) => entry.url.includes("/fr/cartes/")).map((entry) => (entry.lastModified as Date).getTime()));
    assert.equal((byUrl.get(`${SITE}/fr`)?.lastModified as Date).getTime(), newestCard);
    assert.equal((byUrl.get(`${SITE}/en/cards`)?.lastModified as Date).getTime(), newestCard);
    // Plus d'autres pages de liste publiques (la liste des cartes reste) : tout est sur l'accueil.
    for (const path of ["/fr/comment-jouer", "/en/how-to-play", "/fr/tournois/publics", "/fr/boutiques"]) {
      assert.ok(!byUrl.has(`${SITE}${path}`), path);
    }
    const terms = {
      fr: `${SITE}/fr/cgu`,
      en: `${SITE}/en/terms`,
      de: `${SITE}/de/nutzungsbedingungen`,
      es: `${SITE}/es/condiciones`,
      it: `${SITE}/it/termini`,
    };
    for (const url of Object.values(terms)) {
      const legal = byUrl.get(url);
      assert.ok(legal, url);
      // Alternatives réciproques : chaque version déclare les cinq, plus x-default.
      assert.deepEqual(legal.alternates?.languages, { ...terms, "x-default": terms.en });
      assert.equal(legal.lastModified, undefined);
    }
    for (const path of ["/fr/mentions-legales", "/en/legal-notice", "/de/impressum", "/fr/confidentialite", "/it/privacy"]) {
      assert.ok(byUrl.has(`${SITE}${path}`), path);
    }
    // Connexion : noindex, donc hors du sitemap.
    assert.ok(!byUrl.has(`${SITE}/fr/connexion`));

    const gameCard = await prisma.card.findFirst({ where: { isActive: true, cardType: "Legend" }, select: { slug: true } });
    if (gameCard) {
      assert.ok(byUrl.has(`${SITE}/fr/cartes/${gameCard.slug}`));
      assert.ok(byUrl.get(`${SITE}/en/cards/${gameCard.slug}`)?.lastModified instanceof Date);
    }
    const sealed = await prisma.card.findFirst({ where: { cardType: "Sealed" }, select: { slug: true } });
    if (sealed) assert.ok(!byUrl.has(`${SITE}/fr/cartes/${sealed.slug}`));
  });

  it("modifier un tournoi met à jour sa date de modification", async () => {
    const id = await tournament({ publicInDays: 12 });
    const before = (await sitemap.buildSitemap()).find((entry) => entry.url === `${SITE}/fr/tournois/publics/${id}`)?.lastModified as Date;
    await new Promise((resolve) => setTimeout(resolve, 20));
    await run(id, { type: "updateSettings", settings: { description: "Nouvelle description" } });
    const after = (await sitemap.buildSitemap()).find((entry) => entry.url === `${SITE}/fr/tournois/publics/${id}`)?.lastModified as Date;
    assert.ok(after.getTime() > before.getTime());
  });
});

/** Titre affiché : chaîne, ou { absolute } quand la marque ne tient pas. */
function titleText(title: unknown): string {
  return typeof title === "string" ? title : (title as { absolute: string }).absolute;
}

describe("métadonnées des fiches", () => {
  it("tournoi public : titre, canonique et hreflang ; annulé : noindex", async () => {
    const id = await tournament({ publicInDays: 7, name: `Night City Open ${stamp}` });
    const meta = await tournamentPages.tournamentMetadata("en", id);
    // Sans place pour la marque, le titre est absolu ({ absolute }).
    const title = titleText(meta.title);
    assert.match(title, /^Night City Open .* — Cyberpunk TCG tournament$/);
    assert.ok(title.length <= TITLE_MAX);
    assert.equal(meta.alternates?.canonical, `/en/tournaments/${id}`);
    assert.deepEqual(meta.alternates?.languages, {
      fr: `/fr/tournois/publics/${id}`,
      en: `/en/tournaments/${id}`,
      de: `/de/turniere/${id}`,
      es: `/es/torneos/${id}`,
      it: `/it/tornei/${id}`,
      "x-default": `/en/tournaments/${id}`,
    });
    const italian = await tournamentPages.tournamentMetadata("it", id);
    assert.match(titleText(italian.title), /^Night City Open .* — torneo di Cyberpunk TCG$/);
    assert.equal(italian.alternates?.canonical, `/it/tornei/${id}`);
    assert.equal(meta.robots, undefined);
    assert.ok(String(meta.description).length <= 160);

    const cancelled = await tournament({ publicInDays: 7, cancel: true });
    const cancelledMeta = await tournamentPages.tournamentMetadata("fr", cancelled);
    assert.deepEqual(cancelledMeta.robots, { index: false, follow: true });
  });

  it("tournoi privé ou inconnu : noindex", async () => {
    const privateId = await tournament();
    assert.deepEqual((await tournamentPages.tournamentMetadata("fr", privateId)).robots, { index: false, follow: false });
    assert.deepEqual((await tournamentPages.tournamentMetadata("fr", "inconnu")).robots, { index: false, follow: false });
  });

  it("boutique : titre localisé et description par défaut", async () => {
    const slug = await shop(`seo-${stamp}`, "verified");
    const fr = await shopPages.shopMetadata("fr", slug);
    const title = titleText(fr.title);
    assert.match(title, /^Boutique seo-.*, boutique Cyberpunk TCG à Lyon$/);
    assert.ok(title.length <= TITLE_MAX);
    assert.match(String(fr.description), /tournois Cyberpunk TCG à venir/);
    const en = await shopPages.shopMetadata("en", slug);
    assert.equal(en.alternates?.canonical, `/en/shops/${slug}`);
    const rejected = await shop(`seo-meta-rejected-${stamp}`, "rejected");
    assert.deepEqual((await shopPages.shopMetadata("fr", rejected)).robots, { index: false, follow: false });
  });

  it("carte : nom anglais dans le titre, prix dans la description ; non traduite : noindex et hors des alternatives", async () => {
    const { loadPublicCards } = await import("../../src/lib/seo/catalog-data");
    const cardPage = await import("../../src/components/public-site/card-page");
    const french = await loadPublicCards("fr");

    const titleOf = (meta: Awaited<ReturnType<typeof cardPage.cardMetadata>>) =>
      titleText(meta.title);
    const richLength = (card: (typeof french)[number]) => `${card.name} (${card.englishName}) — Cyberpunk TCG`.length;
    const withEnglish = french.filter((card) => card.translated && card.name !== card.englishName && card.marketPrice);

    const short = withEnglish.find((card) => richLength(card) <= TITLE_MAX);
    assert.ok(short, "une carte avec impression française, prix et nom court");
    const meta = await cardPage.cardMetadata("fr", short.slug);
    assert.ok(titleOf(meta).includes(`(${short.englishName})`), titleOf(meta));
    assert.match(String(meta.description), /Prix Cardmarket : /);
    assert.equal(meta.robots, undefined);
    // Nom trop long pour le titre enrichi : repli sur « Nom — carte Cyberpunk TCG : prix », puis « Nom — Cyberpunk TCG », jamais coupé.
    const long = withEnglish.find((card) => richLength(card) > TITLE_MAX);
    if (long) {
      const mid = `${long.name} — carte Cyberpunk TCG : prix`;
      assert.equal(titleOf(await cardPage.cardMetadata("fr", long.slug)), mid.length <= TITLE_MAX ? mid : `${long.name} — Cyberpunk TCG`);
    }

    const untranslated = french.find((card) => !card.translated);
    if (untranslated) {
      assert.deepEqual((await cardPage.cardMetadata("fr", untranslated.slug)).robots, { index: false, follow: true });
      const english = await cardPage.cardMetadata("en", untranslated.slug);
      const languages = english.alternates?.languages as Record<string, string>;
      assert.equal(languages.fr, undefined);
      assert.equal(languages.en, `/en/cards/${untranslated.slug}`);
      const entries = await sitemap.buildSitemap();
      assert.ok(!entries.some((entry) => entry.url === `${SITE}/fr/cartes/${untranslated.slug}`));
      assert.ok(entries.some((entry) => entry.url === `${SITE}/en/cards/${untranslated.slug}`));
    }
  });

  it("pages carrefour : dans le sitemap des cinq langues, titre localisé, inconnue : noindex", async () => {
    const hubPages = await import("../../src/components/public-site/card-hub-pages");
    const entries = await sitemap.buildSitemap();
    const urls = new Set(entries.map((entry) => entry.url));
    for (const path of ["/fr/cartes/couleur/red", "/en/cards/color/red", "/de/karten/farbe/red", "/es/cartas/color/red", "/it/carte/colore/red"]) {
      assert.ok(urls.has(`${SITE}${path}`), path);
    }
    assert.ok(urls.has(`${SITE}/fr/cartes/extension/welcome-to-night-city-retail`));
    assert.ok([...urls].some((url) => url.startsWith(`${SITE}/fr/cartes/affiliation/`)));
    assert.ok([...urls].some((url) => url.startsWith(`${SITE}/en/cards/artist/`)));

    const red = await hubPages.hubMetadata("fr", "color", "red");
    assert.match(String(red.title), /^Cartes rouges/);
    assert.equal(red.alternates?.canonical, "/fr/cartes/couleur/red");
    assert.equal((red.alternates?.languages as Record<string, string>).en, "/en/cards/color/red");
    assert.ok(String(red.description).length <= 160);
    assert.deepEqual((await hubPages.hubMetadata("fr", "affiliation", "inconnue")).robots, { index: false, follow: false });
  });

  it("rapport méta : indexable, canonique, 5 langues et x-default, fil RSS ; inconnu ou LJD : noindex", async () => {
    const reportPages = await import("../../src/components/decks/meta/reports/report-pages");
    const date = new Date(Date.UTC(2031, 1, 7));
    const weekly = await prisma.metaEvent.create({
      data: { slug: `weekly-meta-2031-w06-${stamp}`, kind: "weekly", name: "Week 6", date, sourceUrl: "https://example.com/w6", importedAt: date },
    });
    const ljd = await prisma.metaEvent.create({ data: { slug: `ljd-meta-${stamp}`, kind: "ljd", name: "LJD", date, sourceUrl: "https://example.com/l", importedAt: date } });
    metaEventIds.push(weekly.id, ljd.id);

    const meta = await reportPages.reportMetadata("en", weekly.slug);
    assert.equal(meta.robots, undefined);
    assert.equal(meta.alternates?.canonical, `/en/decks/meta/rapports/${weekly.slug}`);
    assert.deepEqual(Object.keys(meta.alternates?.languages ?? {}).sort(), ["de", "en", "es", "fr", "it", "x-default"]);
    assert.deepEqual(meta.alternates?.types, { "application/rss+xml": "/rss/meta/en.xml" });
    // Slug suffixé par le test : pas un slug hebdo reconnu, le titre est le nom de l'événement.
    assert.ok(titleText(meta.title).length <= TITLE_MAX);
    assert.deepEqual((await reportPages.reportMetadata("fr", ljd.slug)).robots, { index: false, follow: false });
    assert.deepEqual((await reportPages.reportMetadata("fr", `inconnu-${stamp}`)).robots, { index: false, follow: false });
  });

  it("pages personnage : titre sans double marque, canonique, sitemap et hreflang des seules langues où toutes ses cartes sont traduites", async () => {
    const hubPages = await import("../../src/components/public-site/card-hub-pages");
    const { loadPublicCardsByLocale } = await import("../../src/lib/seo/catalog-data");
    const { cardHubs } = await import("../../src/lib/seo/card-hubs");
    const { localizedPath } = await import("../../src/i18n/paths");
    const byLocale = await loadPublicCardsByLocale();
    const urls = new Set((await sitemap.buildSitemap()).map((entry) => entry.url));

    const goro = await hubPages.hubMetadata("en", "character", "goro-takemura");
    // Pas de suffixe « — Cyberpunk TCG » (le titre nomme déjà le jeu), seulement la marque du site.
    assert.match(String(goro.title), /^Goro Takemura — all Cyberpunk TCG cards( · .+)?$/);
    assert.doesNotMatch(String(goro.title), /cards — Cyberpunk TCG/);
    assert.equal(goro.alternates?.canonical, "/en/cards/character/goro-takemura");
    assert.equal(goro.robots, undefined);
    assert.ok(urls.has(`${SITE}/en/cards/character/goro-takemura`));

    // Chaque page : une langue est dans le sitemap et le hreflang si et seulement si toutes ses cartes y sont traduites.
    for (const hub of cardHubs(byLocale.get("en") ?? [], "character")) {
      const meta = await hubPages.hubMetadata("en", "character", hub.slug);
      const languages = meta.alternates?.languages as Record<string, string>;
      for (const [locale, cards] of byLocale) {
        const translated = hub.cards.every((card) => cards.find((other) => other.slug === card.slug)?.translated);
        const path = localizedPath("cardCharacter", locale, { slug: hub.slug });
        assert.equal(urls.has(`${SITE}${path}`), translated, `${locale} ${hub.slug}`);
        assert.equal(languages[locale], translated ? path : undefined, `${locale} ${hub.slug}`);
        if (!translated) assert.deepEqual((await hubPages.hubMetadata(locale, "character", hub.slug)).robots, { index: false, follow: true });
      }
    }
    assert.deepEqual((await hubPages.hubMetadata("fr", "character", "satori")).robots, { index: false, follow: false });
    // Parcourt tout le catalogue dans toutes les langues : ~170 s seul, davantage quand d'autres fichiers tournent en parallèle.
  }, 600_000);
});
