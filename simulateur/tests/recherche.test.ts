import { describe, expect, it } from "vitest";
import { mulberry32 } from "../src/engine";
import { SANS_PLAFOND } from "../src/etude/commun";
import { construireDonnees } from "../src/recherche/donnees";
import { crossoverDecks, initialDeck, mutateDeck, toDeckList } from "../src/recherche/genome-deck";
import type { SearchResult } from "../src/recherche";
import { allowedCards, isPlayable, legendTrios, ownedAllowed, possibleTrios, repair } from "../src/recherche/regles";
import { controlerDeck, type CarteRegles } from "../src/regles-deck";
import type { CardDef, CardType } from "../src/types";
import cartes from "./fixtures/cartes.json";

type Row = (typeof cartes)[number];
const ROWS: Row[] = cartes;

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

// Mêmes champs que loadCartesRegles.
function toRegles(c: Row): CarteRegles {
  return { code: c.code, name: c.name, label: c.subname ? `${c.name}: ${c.subname}` : c.name, type: c.cardType as CardType, color: c.color ?? "", cost: c.cost, ram: c.ram ?? 0, legality: c.legality };
}

const DEFS = new Map(ROWS.map((c) => [c.code, toDef(c)]));
const REGLES = new Map(ROWS.map((c) => [c.code, toRegles(c)]));

/** Anomalies vues par les règles de construction, Legends comprises. */
function appIssues(legends: string[], cards: string[], side: string[] = []) {
  return controlerDeck(legends, cards, side, REGLES);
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

describe("contrôle d'un deck", () => {
  const trio = legendTrios(DEFS)[0];
  const permises = allowedCards(DEFS, trio);
  const deck40 = Array.from({ length: 40 }, (_, i) => permises[Math.floor(i / 3)]);

  it("accepte un deck conforme et signale chaque règle enfreinte", () => {
    expect(controlerDeck(trio, deck40, [], REGLES)).toEqual([]);
    const codes = (a: { code: string }[]) => a.map((x) => x.code);
    expect(codes(controlerDeck(trio.slice(0, 2), deck40, [], REGLES))).toContain("legendes");
    expect(codes(controlerDeck(trio, deck40.slice(0, 39), [], REGLES))).toContain("taille");
    expect(codes(controlerDeck(trio, deck40, [deck40[0]], REGLES))).toContain("exemplaires");
    expect(codes(controlerDeck(trio, deck40, Array<string>(8).fill(permises[20]), REGLES))).toContain("side");
    expect(codes(controlerDeck(trio, [...deck40.slice(0, 39), "cb-inconnue"], [], REGLES))).toEqual(["inconnue"]);
    const horsRam = [...REGLES.values()].find((c) => c.type !== "Legend" && c.ram > 0 && !permises.includes(c.code) && c.legality !== "not-legal");
    if (horsRam) expect(codes(controlerDeck(trio, [...deck40.slice(0, 39), horsRam.code], [], REGLES))).toContain("ram");
    const memeNom = [...REGLES.values()].filter((c) => c.type === "Legend").find((c, _, all) => all.some((o) => o.code !== c.code && o.name === c.name));
    if (memeNom) {
      const double = [...REGLES.values()].find((o) => o.type === "Legend" && o.code !== memeNom.code && o.name === memeNom.name) as CarteRegles;
      expect(codes(controlerDeck([memeNom.code, double.code, trio[2]], deck40, [], REGLES))).toContain("legende-en-double");
    }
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
    const notLegal = ROWS.find((c) => c.legality === "not-legal" && c.cardType !== "Legend");
    for (const t of trios.slice(0, 40)) {
      const allowed = allowedCards(DEFS, t);
      if (notLegal) expect(allowed).not.toContain(notLegal.code);
      expect(allowed).not.toContain("cb-kiroshi-optics");
      for (const c of allowed) expect(appIssues(t, [c, ...allowed.slice(0, 39)]).filter((i) => i.code === "ram" || i.code === "non-legale")).toEqual([]);
    }
  });

  it("répare un deck hors règles et le rend conforme pour l'app", () => {
    const rng = mulberry32(1);
    const t = trios[0];
    const allowed = allowedCards(DEFS, t);
    const counts = repair({ [allowed[0]]: 7, "cb-kiroshi-optics": 2, [allowed[1]]: 40, [allowed[2]]: 30 }, allowed, rng, SANS_PLAFOND);
    const cards = Object.entries(counts).flatMap(([c, n]) => Array<string>(n).fill(c));
    expect(cards.length).toBeLessThanOrEqual(50);
    expect(appIssues(t, cards)).toEqual([]);
    const small = repair({}, allowed, rng, SANS_PLAFOND);
    expect(Object.values(small).reduce((s, n) => s + n, 0)).toBe(40);
  });
});

describe("données publiées", () => {
  const legends = legendTrios(DEFS)[0];
  const ctx = { defs: DEFS, allowed: allowedCards(DEFS, legends), popularity: new Map<string, number>(), plafond: SANS_PLAFOND };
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

  it("produit une liste texte « N Nom: Sous-titre » complète, side après « Sideboard: »", () => {
    const d = construireDonnees(result, { defs: DEFS, cards: REGLES, metas: 2, scale: 1, mode: "rapide", iaVolume: "test", iaPubliee: "test", cartes: "toutes les cartes jouables" });
    const { texte } = d.liste_texte[0] as { texte: string };
    const [principal, side] = texte.split("\n\nSideboard:\n");
    const parLabel = new Map([...REGLES.values()].map((c) => [c.label, c.code]));
    const lire = (bloc: string) =>
      bloc.split("\n").map((l) => {
        const m = /^(\d+) (.+)$/.exec(l) as RegExpExecArray;
        return { code: parLabel.get(m[2]), n: Number(m[1]) };
      });
    const lignes = lire(principal);
    expect(lignes.every((l) => l.code)).toBe(true);
    expect(lignes.slice(0, 3).map((l) => l.code)).toEqual(expect.arrayContaining(legends));
    expect(lignes.reduce((s, l) => s + l.n, 0)).toBe(3 + Object.values(counts).reduce((s, n) => s + n, 0));
    expect(lire(side)).toEqual([{ code: sideCode, n: 2 }]);
    // Méta : matchs Bo3 avec side ; panthéon : matchs de validation sans side.
    expect(d.matchups).toEqual([
      { adversaire: "A", ...col(72), side: "oui" },
      { adversaire: "B", ...col(52.5), side: "oui" },
      { adversaire: "P", ...col(48), side: "non" },
    ]);
  });

  it("refuse de publier un deck hors règles", () => {
    const bad = { ...result, winner: { ...result.winner, genome: { legends, counts: { [ctx.allowed[0]]: 4 } } } };
    expect(() => construireDonnees(bad, { defs: DEFS, cards: REGLES, metas: 2, scale: 1, mode: "rapide", iaVolume: "test", iaPubliee: "test", cartes: "toutes les cartes jouables" })).toThrow(/hors règles/);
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
      const ctx = { defs: DEFS, allowed: allowedCards(DEFS, legends), popularity, plafond: SANS_PLAFOND };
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
    const ctx = { defs: DEFS, allowed: allowedCards(DEFS, legends), popularity: new Map<string, number>(), plafond: SANS_PLAFOND };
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

describe("recherche limitée à la collection du joueur", () => {
  const trio = legendTrios(DEFS)[0];
  const permises = allowedCards(DEFS, trio);
  // Les 3 Legends, 14 cartes en 3 exemplaires (42) et une carte en 1 exemplaire.
  const possede = new Map<string, number>([...trio.map((l) => [l, 1] as const), ...permises.slice(0, 14).map((c) => [c, 3] as const), [permises[14], 1]]);
  const plafond = (c: string) => Math.min(3, possede.get(c) ?? 0);

  it("ne garde que les trios de Legends possédés qui permettent 40 cartes", () => {
    const trios = possibleTrios(DEFS, plafond);
    expect(trios).toContainEqual(trio);
    for (const t of trios) for (const l of t) expect(plafond(l)).toBeGreaterThan(0);
    // Deux cartes en moins : 12 × 3 + 1 = 37 exemplaires, pas assez pour 40.
    const court = (c: string) => (c === permises[0] || c === permises[1] ? 0 : plafond(c));
    expect(possibleTrios(DEFS, court)).not.toContainEqual(trio);
  });

  it("ne propose que des cartes possédées, dans la limite des exemplaires", () => {
    const rng = mulberry32(5);
    const ctx = { defs: DEFS, allowed: ownedAllowed(DEFS, trio, plafond), popularity: new Map<string, number>(), plafond };
    expect(ctx.allowed).toHaveLength(15);
    for (let s = 0; s < 100; s++) {
      const a = initialDeck(ctx, rng);
      const b = mutateDeck(a, ctx, rng);
      const c = crossoverDecks(a, b, ctx, rng);
      for (const counts of [a, b, c]) {
        for (const [code, n] of Object.entries(counts)) expect(n).toBeLessThanOrEqual(plafond(code));
        expect(appIssues(trio, toDeckList({ legends: trio, counts }, "x").cards)).toEqual([]);
      }
    }
  });
});
