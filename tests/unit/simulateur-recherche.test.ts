import { describe, expect, it } from "vitest";
import { mulberry32 } from "../../scripts/simulateur/engine";
import { construireDonnees } from "../../scripts/simulateur/recherche/donnees";
import { crossoverDecks, initialDeck, mutateDeck, toDeckList } from "../../scripts/simulateur/recherche/genome-deck";
import type { SearchResult } from "../../scripts/simulateur/recherche";
import { allowedCards, isPlayable, legendTrios, repair } from "../../scripts/simulateur/recherche/regles";
import type { CardDef, CardType } from "../../scripts/simulateur/types";
import { analyzeDeck, parseDeckText } from "../../src/lib/deck-rules";
import type { CardDTO } from "../../src/lib/types";
import catalog from "../fixtures/catalog.json";

type Row = (typeof catalog.cards)[number];
const ROWS = catalog.cards.filter((c: Row) => c.cardType && ["Legend", "Unit", "Gear", "Program"].includes(c.cardType));

// Mêmes champs que loadDefs, sans la base.
function toDef(c: Row): CardDef {
  return {
    code: c.code,
    name: c.name,
    type: c.cardType as CardType,
    color: c.color ?? "",
    cost: c.cost,
    power: c.power ?? 0,
    ram: c.ram ?? 0,
    sell: Boolean(c.isEddiable),
    tags: [],
    blocker: false,
    quick: false,
    goSolo: false,
    adrenaline: false,
    text: "",
    playable: isPlayable(c),
  };
}

function toDTO(c: Row): CardDTO {
  return { id: c.code, externalId: c.externalId, slug: c.slug, name: c.name, subname: c.subname, canonicalName: c.canonicalName, rulesText: null, flavorText: null, color: c.color, cardType: c.cardType, isEddiable: c.isEddiable, cost: c.cost, power: c.power, ram: c.ram, legality: c.legality, tags: [], keywords: [] };
}

const DEFS = new Map(ROWS.map((c: Row) => [c.code, toDef(c)]));
const DTOS = new Map(ROWS.map((c: Row) => [c.code, toDTO(c)]));

/** Anomalies vues par l'app (src/lib/deck-rules.ts), Legends comprises. */
function appIssues(legends: string[], cards: string[], side: string[] = []) {
  const entries = (codes: string[]) => [...new Set(codes)].map((cardId) => ({ cardId, quantity: codes.filter((c) => c === cardId).length }));
  return analyzeDeck(entries([...legends, ...cards]), DTOS, entries(side)).issues;
}

describe("isPlayable", () => {
  it("écarte les cartes inactives, non légales, hors jeu principal ou non codées", () => {
    const base = { code: "cb-x", isActive: true, legality: "legal" };
    expect(isPlayable(base)).toBe(true);
    expect(isPlayable({ ...base, legality: null })).toBe(true);
    expect(isPlayable({ ...base, legality: "not-legal" })).toBe(false);
    expect(isPlayable({ ...base, isActive: false })).toBe(false);
    expect(isPlayable({ ...base, code: "dmarket:1" })).toBe(false);
    expect(isPlayable({ ...base, code: "cb-kiroshi-optics" })).toBe(false);
  });
});

describe("règles de construction", () => {
  const trios = legendTrios(DEFS);

  it("ne forme que des trios de Legends jouables aux noms distincts", () => {
    expect(trios.length).toBeGreaterThan(100);
    for (const t of trios) {
      expect(new Set(t.map((c) => DEFS.get(c)?.name)).size).toBe(3);
      for (const c of t) expect(DEFS.get(c)?.playable).toBe(true);
    }
  });

  it("ne permet que des cartes jouables dans la RAM des Legends", () => {
    const notLegal = ROWS.find((c: Row) => c.legality === "not-legal" && c.cardType !== "Legend");
    for (const t of trios.slice(0, 40)) {
      const allowed = allowedCards(DEFS, t);
      if (notLegal) expect(allowed).not.toContain(notLegal.code);
      expect(allowed).not.toContain("cb-kiroshi-optics");
      for (const c of allowed) expect(appIssues(t, [c, ...allowed.slice(0, 39)]).filter((i) => i.code === "ram" || i.code === "not-legal")).toEqual([]);
    }
  });

  it("répare un deck hors règles et le rend conforme pour l'app", () => {
    const rng = mulberry32(1);
    const t = trios[0];
    const allowed = allowedCards(DEFS, t);
    const counts = repair({ [allowed[0]]: 7, "cb-kiroshi-optics": 2, [allowed[1]]: 40, [allowed[2]]: 30 }, allowed, rng);
    const cards = Object.entries(counts).flatMap(([c, n]) => Array<string>(n).fill(c));
    expect(cards.length).toBeLessThanOrEqual(50);
    expect(appIssues(t, cards)).toEqual([]);
    const small = repair({}, allowed, rng);
    expect(Object.values(small).reduce((s, n) => s + n, 0)).toBe(40);
  });
});

describe("données publiées", () => {
  const legends = legendTrios(DEFS)[0];
  const ctx = { defs: DEFS, allowed: allowedCards(DEFS, legends), popularity: new Map<string, number>() };
  const counts = initialDeck(ctx, mulberry32(8));
  const col = (victoires: number) => ({ matchs: 50, victoires, partie_1: victoires - 5, parties_2_3: victoires + 5 });
  const ev = { genome: { legends, counts }, score: 61.25, per: { A: 70, B: 52.5, P: 48 }, cols: { A: col(70), B: col(52.5), P: col(48) } };
  const sideCode = ctx.allowed.find((c) => !counts[c]) as string;
  const result: SearchResult = {
    trios: [{ legends, score: 55, best: ev }],
    generations: [{ generation: 1, trio: legends, meilleur: 61.3, moyenne: 50 }],
    finalists: [{ ...ev, matchs: 150 }],
    winner: { ...ev, matchs: 150 },
    hall: [{ name: "P", legends, cards: [] }],
    side: {
      side: [{ code: sideCode, carte: "x", exemplaires: 2, type: "Unit", cout: 2, couleur: "Red" }],
      plans: [],
      tri_entrees: [],
      resultat: [
        { adversaire: "A", poids_meta: 60, sans_side: 70, avec_side: 72, gain: 2, ...col(72), plan: [] },
        { adversaire: "B", poids_meta: 40, sans_side: 52.5, avec_side: 52.5, gain: 0, ...col(52.5), plan: [] },
      ],
    },
    volumes: { criblage: 4, evolution: { trios: 1, population: 4, generations: 1, parParAdversaire: 1 }, validation: 50, matchsPublies: 200 },
  };

  it("produit une liste que l'import de l'app relit sans perte", () => {
    const d = construireDonnees(result, { defs: DEFS, cards: DTOS, metas: 2, scale: 1, mode: "rapide", iaVolume: "test", iaPubliee: "test" });
    const { texte } = d.liste_texte[0] as { texte: string };
    const parsed = parseDeckText(texte, [...DTOS.values()]);
    expect(parsed.unmatched).toEqual([]);
    expect(parsed.entries.reduce((s, e) => s + e.quantity, 0)).toBe(3 + Object.values(counts).reduce((s, n) => s + n, 0));
    expect(parsed.sideboard).toEqual([{ cardId: sideCode, quantity: 2 }]);
    // Méta : matchs Bo3 avec side ; panthéon : matchs de validation sans side.
    expect(d.matchups).toEqual([
      { adversaire: "A", ...col(72), side: "oui" },
      { adversaire: "B", ...col(52.5), side: "oui" },
      { adversaire: "P", ...col(48), side: "non" },
    ]);
  });

  it("refuse de publier un deck hors règles", () => {
    const bad = { ...result, winner: { ...result.winner, genome: { legends, counts: { [ctx.allowed[0]]: 4 } } } };
    expect(() => construireDonnees(bad, { defs: DEFS, cards: DTOS, metas: 2, scale: 1, mode: "rapide", iaVolume: "test", iaPubliee: "test" })).toThrow(/hors règles/);
  });
});

describe("génome de deck", () => {
  it("1000 decks générés, mutés et croisés restent conformes pour l'app", () => {
    const rng = mulberry32(42);
    const trios = legendTrios(DEFS);
    const popularity = new Map([[allowedCards(DEFS, trios[0])[0], 10]]);
    let checked = 0;
    while (checked < 1000) {
      const legends = trios[Math.floor(rng() * trios.length)];
      const ctx = { defs: DEFS, allowed: allowedCards(DEFS, legends), popularity };
      if (ctx.allowed.length * 3 < 40) continue;
      const a = initialDeck(ctx, rng);
      const b = mutateDeck(initialDeck(ctx, rng), ctx, rng);
      const c = mutateDeck(crossoverDecks(a, b, ctx, rng), ctx, rng);
      for (const counts of [a, b, c]) {
        const deck = toDeckList({ legends, counts }, "x");
        expect(appIssues(legends, deck.cards)).toEqual([]);
        checked++;
      }
    }
  }, 30_000);

  it("le croisement ne prend que des cartes des parents tant qu'il reste au moins 40 cartes", () => {
    const legends = legendTrios(DEFS)[0];
    const ctx = { defs: DEFS, allowed: allowedCards(DEFS, legends), popularity: new Map<string, number>() };
    for (let s = 0; s < 50; s++) {
      const rng = mulberry32(s);
      const a = initialDeck(ctx, rng);
      const b = initialDeck(ctx, rng);
      const child = crossoverDecks(a, b, ctx, rng);
      const fromParents = Object.keys(child).every((c) => c in a || c in b);
      // Seule la réparation (enfant tombé sous 40) peut ajouter une carte nouvelle.
      if (!fromParents) expect(Object.values(child).reduce((x, n) => x + n, 0)).toBe(40);
    }
  });
});
