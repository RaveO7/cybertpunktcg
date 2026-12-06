// Decks méta de cyberpunk-tcg-sim.online et de LJD (cf. specs/decks/meta), même code que le cron de production.
// Usage :
//   npx tsx scripts/import-meta-decks.ts --dump   pages brutes dans data/meta-decks-dump/ (non versionné) et
//                                                 extraits sans pseudo dans tests/fixtures/meta-decks/ (tests)
//   npx tsx scripts/import-meta-decks.ts --fixtures  refait les extraits depuis data/meta-decks-dump/
//   npx tsx scripts/import-meta-decks.ts --dry-run   lit et analyse les pages à importer, liste les cartes
//                                                 inconnues, n'écrit rien
//   npx tsx scripts/import-meta-decks.ts             import dans la base locale (DATABASE_URL)
//   npx tsx scripts/import-meta-decks.ts --ljd       import de la seule « Méta classée » de lesjoueursdudimanche.fr

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { APP_USER_AGENT } from "../src/lib/app-user-agent";
import { pagesToRead } from "../src/lib/meta-decks/import";
import { createCardMatcher } from "../src/lib/meta-decks/match";
import { DECK_LINK, parseMetaPage, PLACEMENT_MARKER } from "../src/lib/meta-decks/parse";
import { createMetaSource, type MetaPageRef } from "../src/lib/meta-decks/source";
import { requireLocalDatabase } from "./sql-dump";

const DUMP_DIR = path.join(process.cwd(), "data", "meta-decks-dump");
const FIXTURES_DIR = path.join(process.cwd(), "tests", "fixtures", "meta-decks");
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Extrait d'une page pour les tests : en-tête du rapport, puis chaque liste depuis son numéro de rang.
 * Images et textes libres (titres, pseudos, légendes) sont vidés : aucun pseudo de joueur dans le dépôt.
 */
function excerpt(html: string) {
  const parts = [
    html.match(/<nav[^>]*aria-label="Breadcrumb"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? "",
    html.match(/<section[^>]*aria-labelledby="report-title"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? "",
  ];
  let from = 0;
  for (const link of html.matchAll(DECK_LINK)) {
    const segment = html.slice(from, link.index);
    const marker = [...segment.matchAll(PLACEMENT_MARKER)].at(-1);
    // Le paramètre `name` du lien contient le pseudo du joueur : retiré.
    const href = link[0].replace(/&amp;name=[^"&]*/, "");
    if (marker?.index != null) parts.push(`<article>${segment.slice(marker.index)}${href}></a></article>`);
    from = (link.index ?? 0) + link[0].length;
  }
  return parts
    .join("\n")
    .replace(/<img[^>]*>/g, "")
    .replace(/<(h[1-6]|b|small|strong|th|p)([^>]*)>[^<]*<\/\1>/g, (_, tag: string, attributes: string) =>
      tag === "p" && parts[1].includes(attributes) ? _ : `<${tag}${attributes}></${tag}>`,
    );
}

async function dump() {
  const source = createMetaSource({ fetch, userAgent: APP_USER_AGENT, sleep });
  const pages = await source.listPages();
  if (pages.status === "error") throw new Error(`Plan du site illisible : ${pages.reason}`);
  await Promise.all([mkdir(DUMP_DIR, { recursive: true }), mkdir(FIXTURES_DIR, { recursive: true })]);
  await writeFile(path.join(DUMP_DIR, "index.json"), `${JSON.stringify(pages.value, null, 2)}\n`);
  console.log(`${pages.value.length} pages méta dans le plan du site.`);

  // Dernier top hebdo et deux autres rapports : assez pour couvrir les mises en page.
  const picked: MetaPageRef[] = [
    ...pages.value.filter((page) => page.slug.startsWith("weekly-meta-")).slice(0, 1),
    ...pages.value.filter((page) => !page.slug.startsWith("weekly-meta-")).slice(0, 2),
  ];
  for (const page of picked) {
    const html = await source.fetchPage(page.url);
    if (html.status !== "ok") throw new Error(html.reason);
    await writeFile(path.join(DUMP_DIR, `${page.slug}.html`), html.value);
    await writeFile(path.join(FIXTURES_DIR, `${page.slug}.html`), excerpt(html.value));
    console.log(`enregistré : ${page.slug}.html (${Math.round(html.value.length / 1024)} Ko)`);
  }
}

/** Refait les extraits de test depuis les pages déjà enregistrées, sans requête au site. */
async function fixtures() {
  const files = (await readdir(DUMP_DIR)).filter((file) => file.endsWith(".html"));
  await mkdir(FIXTURES_DIR, { recursive: true });
  for (const file of files) {
    await writeFile(path.join(FIXTURES_DIR, file), excerpt(await readFile(path.join(DUMP_DIR, file), "utf8")));
    console.log(`extrait : ${file}`);
  }
}

async function run(dryRun: boolean, ljd: boolean) {
  requireLocalDatabase();
  const [{ prisma }, { importLjdMetaDecks, importMetaDecks }] = await Promise.all([import("../src/lib/prisma"), import("../src/lib/meta-decks/import")]);
  const deps = { fetch, userAgent: APP_USER_AGENT, sleep };
  try {
    if (!dryRun) {
      const result = await (ljd ? importLjdMetaDecks : importMetaDecks)(prisma, deps);
      console.log(JSON.stringify(result, null, 2));
      if (result.status === "failed" || result.unreadable.length > 0) process.exitCode = 1;
      return;
    }
    const source = createMetaSource(deps);
    const listed = await source.listPages();
    if (listed.status === "error") throw new Error(listed.reason);
    const imported = await prisma.metaEvent.findMany({ select: { slug: true, date: true } });
    const refs = pagesToRead(listed.value, new Map(imported.map((event) => [event.slug, event.date])), new Date());
    const match = createCardMatcher(await prisma.card.findMany({ select: { id: true, slug: true, name: true, subname: true } }));
    const unknown = new Set<string>();
    for (const ref of refs) {
      const html = await source.fetchPage(ref.url);
      if (html.status === "error") throw new Error(html.reason);
      if (html.status === "gone") {
        console.log(`absente : ${html.reason}`);
        continue;
      }
      const page = parseMetaPage(html.value, ref.slug);
      if (page.status === "error") {
        console.log(`illisible : ${page.reason}`);
        continue;
      }
      for (const deck of page.value.decks) for (const line of match(deck.cards)) if (line.unknownName) unknown.add(line.unknownName);
      console.log(`${ref.slug} : ${page.value.kind}, ${page.value.date.toISOString().slice(0, 10)}, ${page.value.decks.length} decks`);
    }
    console.log(`${refs.length} pages à importer ; cartes inconnues : ${unknown.size ? [...unknown].join(", ") : "aucune"}`);
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has("--dump")) return dump();
  if (args.has("--fixtures")) return fixtures();
  return run(args.has("--dry-run"), args.has("--ljd"));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
