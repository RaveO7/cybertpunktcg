/**
 * Analyse des pages méta enregistrées (extraits sans pseudo) et rapprochement avec le catalogue.
 * Cf. specs/decks/meta.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import { pagesToRead } from "../../src/lib/meta-decks/import";
import { createCardMatcher, deckFingerprint } from "../../src/lib/meta-decks/match";
import { parseMetaPage, parseReportDate } from "../../src/lib/meta-decks/parse";

const fixture = (slug: string) => readFileSync(path.join(__dirname, "../fixtures/meta-decks", `${slug}.html`), "utf8");

function parsed(slug: string) {
  const result = parseMetaPage(fixture(slug), slug);
  assert.equal(result.status, "ok", result.status === "error" ? result.reason : "");
  return result.status === "ok" ? result.value : (null as never);
}

const copies = (cards: { quantity: number }[]) => cards.reduce((sum, card) => sum + card.quantity, 0);

describe("parseMetaPage", () => {
  it("top 10 hebdomadaire : 10 decks classés, date de fin de semaine", () => {
    const page = parsed("weekly-meta-2026-w48");
    assert.equal(page.kind, "weekly");
    assert.equal(page.date.toISOString().slice(0, 10), "2026-11-28");
    assert.deepEqual(page.decks.map((deck) => deck.placement), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const deck of page.decks) assert.equal(copies(deck.cards), 43);
  });

  it("sideboard lu dans le paramètre `sideboard` du lien, à part du deck", () => {
    const page = parsed("season-1");
    assert.ok(page.decks.some((deck) => deck.sideboard.length > 0));
    for (const deck of page.decks) assert.ok(copies(deck.sideboard) <= 7);
    const html = fixture("weekly-meta-2026-w48").replace(/&amp;sideboard=[^&"]*/g, "");
    const withoutSideboard = parseMetaPage(html, "weekly-meta-2026-w48");
    assert.ok(withoutSideboard.status === "ok");
    assert.ok(withoutSideboard.value.decks.every((deck) => deck.sideboard.length === 0));
  });

  it("top 8 de tournoi : le bloc Champion n'est pas compté deux fois", () => {
    const page = parsed("collector-s-campus-online-friendly-brawl");
    assert.equal(page.kind, "tournament");
    assert.equal(page.name, "Collector’s Campus Online Friendly Brawl");
    assert.equal(page.date.toISOString().slice(0, 10), "2026-11-23");
    assert.deepEqual(page.decks.map((deck) => deck.placement), [1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("rapport de saison", () => {
    const page = parsed("season-1");
    assert.equal(page.kind, "season");
    assert.equal(page.decks.length, 10);
  });

  it("aucun champ joueur n'est extrait", () => {
    const page = parsed("collector-s-campus-online-friendly-brawl");
    for (const deck of page.decks) assert.deepEqual(Object.keys(deck).sort(), ["cards", "placement", "sideboard"]);
  });

  it("page sans deck ou sans en-tête : erreur", () => {
    assert.equal(parseMetaPage("<html><body>Just a moment...</body></html>", "x").status, "error");
    const header = fixture("weekly-meta-2026-w48").split("<article>")[0];
    assert.equal(parseMetaPage(header, "weekly-meta-2026-w48").status, "error");
  });
});

describe("parseReportDate", () => {
  it("semaine à cheval sur deux années : année suivante", () => {
    assert.equal(parseReportDate("Weekly meta snapshot: Dec 28–Jan 3", "weekly-meta-2026-w53")?.toISOString().slice(0, 10), "2027-01-03");
  });
  it("année écrite", () => {
    assert.equal(parseReportDate("Tournament report · Sep 5 – Nov 15, 2026", "x")?.toISOString().slice(0, 10), "2026-11-15");
  });
  it("sans année ni slug hebdo : illisible", () => {
    assert.equal(parseReportDate("Tournament report · Nov 23", "brawl"), null);
  });
});

describe("createCardMatcher", () => {
  const match = createCardMatcher([
    { id: "a", slug: "alt-cunningham-soulkiller-architect", name: "Alt Cunningham", subname: "Soulkiller Architect" },
    { id: "b", slug: "les-e-le-mens", name: "Les Élémens", subname: null },
    { id: "c", slug: "floor-it", name: "Floor It", subname: null },
  ]);

  it("slug exact, puis nom normalisé, sinon carte inconnue gardée par son nom", () => {
    assert.deepEqual(
      match([
        { code: "cb-alt-cunningham-soulkiller-architect", quantity: 1 },
        { code: "cb-les-elemens", quantity: 3 },
        { code: "cb-brand-new-card", quantity: 2 },
      ]),
      [
        { cardId: "a", unknownName: null, quantity: 1 },
        { cardId: "b", unknownName: null, quantity: 3 },
        { cardId: null, unknownName: "brand new card", quantity: 2 },
      ],
    );
  });

  it("même liste dans un autre ordre : même empreinte ; quantité différente : autre empreinte", () => {
    const one = match([{ code: "cb-floor-it", quantity: 2 }, { code: "cb-les-elemens", quantity: 3 }]);
    const two = match([{ code: "cb-les-elemens", quantity: 3 }, { code: "cb-floor-it", quantity: 2 }]);
    const three = match([{ code: "cb-les-elemens", quantity: 3 }, { code: "cb-floor-it", quantity: 3 }]);
    assert.equal(deckFingerprint(one, []), deckFingerprint(two, []));
    assert.notEqual(deckFingerprint(one, []), deckFingerprint(three, []));
  });

  it("le sideboard compte dans l'empreinte, distinct du deck", () => {
    const deck = match([{ code: "cb-les-elemens", quantity: 3 }]);
    const side = match([{ code: "cb-floor-it", quantity: 2 }]);
    const merged = match([{ code: "cb-les-elemens", quantity: 3 }, { code: "cb-floor-it", quantity: 2 }]);
    assert.notEqual(deckFingerprint(deck, side), deckFingerprint(deck, []));
    assert.notEqual(deckFingerprint(deck, side), deckFingerprint(merged, []));
  });
});

describe("pagesToRead", () => {
  const ref = (slug: string) => ({ slug, url: `https://cyberpunk-tcg-sim.online/meta/${slug}`, lastModified: null });
  const now = new Date("2026-12-03T05:30:00.000Z");

  it("relit les pages nouvelles et celles de moins de 14 jours, jamais les anciennes déjà importées", () => {
    const imported = new Map([
      ["recente", new Date("2026-11-25T00:00:00.000Z")],
      ["ancienne", new Date("2026-11-01T00:00:00.000Z")],
    ]);
    const slugs = pagesToRead([ref("nouvelle"), ref("recente"), ref("ancienne")], imported, now).map((page) => page.slug);
    assert.deepEqual(slugs, ["nouvelle", "recente"]);
  });

  it("au plus `limit` pages par passage : l'historique se rattrape sur plusieurs jours", () => {
    const refs = Array.from({ length: 5 }, (_, index) => ref(`page-${index}`));
    assert.equal(pagesToRead(refs, new Map(), now, 3).length, 3);
  });
});
