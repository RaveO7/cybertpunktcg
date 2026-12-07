/**
 * Lecture de la « Méta classée » de lesjoueursdudimanche.fr (pages simulées dans la forme du site, sans pseudo)
 * et fusion des résultats des deux sources. Cf. specs/decks/meta.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { mergeImportResults } from "../../src/lib/meta-decks/import";
import { parseFrenchNumber, parseLjdDecklist, parseLjdRanking } from "../../src/lib/meta-decks/ljd-parse";
import { LJD_DECKS, ljdDeckPage, ljdDeckPath, ljdHomePage } from "../helpers/ljd-pages";

describe("parseLjdRanking", () => {
  it("trios dans l'ordre affiché, chemin de leur liste, date du relevé ; decks de démarrage ignorés", () => {
    const result = parseLjdRanking(ljdHomePage(LJD_DECKS));
    assert.equal(result.status, "ok");
    assert.ok(result.status === "ok");
    assert.equal(result.value.date.toISOString(), "2026-11-16T00:00:00.000Z");
    assert.deepEqual(
      result.value.trios,
      LJD_DECKS.map((deck, index) => ({ placement: index + 1, name: deck.name, path: ljdDeckPath(deck.slug), stats: { tier: "S", winRate: 56.8, games: 3034 } })),
    );
  });

  it("page sans classement : erreur", () => {
    assert.equal(parseLjdRanking("<html></html>").status, "error");
  });
});

describe("parseFrenchNumber", () => {
  it("pourcentage, milliers à espace fine, valeur absente", () => {
    assert.equal(parseFrenchNumber("58,1 %"), 58.1);
    assert.equal(parseFrenchNumber("6 705"), 6705);
    assert.equal(parseFrenchNumber("1 029"), 1029);
    assert.equal(parseFrenchNumber("—"), null);
    assert.equal(parseFrenchNumber(undefined), null);
  });
});

describe("parseLjdDecklist", () => {
  it("Légendes et deck principal (43 cartes), sideboard à part (7), codes au format cb-<nom>", () => {
    const [deck] = LJD_DECKS;
    const result = parseLjdDecklist(ljdDeckPage(deck), ljdDeckPath(deck.slug));
    assert.ok(result.status === "ok");
    assert.equal(result.value.cards.reduce((sum, card) => sum + card.quantity, 0), 43);
    assert.equal(result.value.sideboard.reduce((sum, card) => sum + card.quantity, 0), 7);
    assert.ok(result.value.cards.some((card) => card.code === "cb-adam-smasher-ender-of-legends"));
  });

  it("page sans liste : erreur", () => {
    assert.equal(parseLjdDecklist("<html></html>", "/x").status, "error");
  });
});

describe("mergeImportResults", () => {
  it("additionne les imports réussis et garde l'échec de l'autre source dans unreadable", () => {
    assert.deepEqual(
      mergeImportResults([
        { status: "failed", reason: "HTTP 403" },
        { status: "imported", events: 1, decks: 8, unreadable: ["LJD : liste vide"] },
      ]),
      { status: "imported", events: 1, decks: 8, unreadable: ["HTTP 403", "LJD : liste vide"] },
    );
  });

  it("deux échecs : échec", () => {
    assert.deepEqual(mergeImportResults([{ status: "failed", reason: "a" }, { status: "failed", reason: "b" }]), { status: "failed", reason: "a ; b" });
  });
});
