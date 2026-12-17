import { describe, expect, it } from "vitest";
import { rapide, type SimContext } from "../src/agents";
import { applySide, gameSetup, matchWinner, nextFirst, playMatch, trioKey, type SidePlan } from "../src/match-bo3";
import { lireMesure, miroir, perdantCommence } from "../src/premier-joueur";
import { colonnesBo3, matchsPour, tauxMatchs, tauxParties } from "../src/resultats";
import { toSidePlan } from "../src/guide/side";
import type { CardDef } from "../src/types";

function card(code: string, type: CardDef["type"], cost: number | null, power: number): CardDef {
  return { code, name: code, type, color: "Red", cost, power, ram: 1, sell: type !== "Unit", tags: [], blocker: false, quick: false, goSolo: false, adrenaline: false, text: "", playable: true };
}

const DEFS = new Map(
  [card("l1", "Legend", null, 0), card("l2", "Legend", null, 0), card("l3", "Legend", null, 0), card("m1", "Legend", null, 0), card("m2", "Legend", null, 0), card("m3", "Legend", null, 0), card("u5", "Unit", 2, 5), card("u10", "Unit", 4, 10), card("prog", "Program", 1, 0)].map((d) => [d.code, d]),
);
const A = { name: "A", legends: ["l1", "l2", "l3"], cards: Array.from({ length: 40 }, (_, i) => (i % 2 ? "u5" : "prog")) };
const B = { name: "B", legends: ["m1", "m2", "m3"], cards: Array.from({ length: 40 }, (_, i) => (i % 3 ? "u10" : "prog")) };
const CTX: SimContext = { defs: DEFS, priors: [] };
const IA = rapide({});

const g = (winner: 0 | 1 | -1) => ({ winner });

describe("match Bo3", () => {
  it("s'arrête dès deux victoires", () => {
    expect(matchWinner([g(0), g(0)])).toBe(0);
    expect(matchWinner([g(1), g(0)])).toBeNull();
    expect(matchWinner([g(1), g(0), g(1)])).toBe(1);
  });

  it("déclare nul un match sans deux victoires au bout de trois parties", () => {
    expect(matchWinner([g(0), g(1), g(-1)])).toBe(-1);
    expect(tauxMatchs([{ winner: -1, games: [] }])).toBe(0.5);
  });

  it("laisse le perdant choisir qui commence, et fait commencer l'autre joueur après une partie nulle", () => {
    expect(nextFirst(0, 1, true)).toBe(0);
    expect(nextFirst(0, 0, true)).toBe(1);
    expect(nextFirst(0, 1, false)).toBe(1);
    expect(nextFirst(1, 0, false)).toBe(0);
    expect(nextFirst(1, -1, true)).toBe(0);
    expect(nextFirst(1, -1, false)).toBe(0);
  });

  it("joue les matchs par paires miroirs : même graine, premier joueur inversé", () => {
    expect([0, 1, 2, 3].map(miroir)).toEqual([
      { k: 0, first: 0 },
      { k: 0, first: 1 },
      { k: 1, first: 0 },
      { k: 1, first: 1 },
    ]);
    expect(matchsPour(10) % 2).toBe(0);
    expect(matchsPour(1)).toBe(4);
  });

  it("lit la place choisie par le perdant dans la mesure en place", () => {
    expect(perdantCommence()).toBe(lireMesure().tauxPremier > 0.5);
  });

  it("joue la partie 1 sans connaître la liste adverse, puis avec la liste de base de la partie 1", () => {
    const plan: SidePlan = { [trioKey(B.legends)]: { entrees: ["u10", "u10"], sorties: ["prog", "prog"] } };
    const p1 = gameSetup([A, B], [plan, null], 0);
    expect(p1.knowledge).toEqual([{ kind: "inconnue" }, { kind: "inconnue" }]);
    expect(p1.decks).toEqual([A, B]);
    const p2 = gameSetup([A, B], [plan, null], 1);
    // B connaît la liste de base de A, pas ses échanges de side.
    expect(p2.knowledge).toEqual([
      { kind: "connue", liste: B },
      { kind: "connue", liste: A },
    ]);
    expect(p2.decks[0].cards.filter((c) => c === "u10")).toHaveLength(2);
    expect(p2.decks[0].cards.filter((c) => c === "prog")).toHaveLength(18);
    expect(p2.decks[0].cards).toHaveLength(40);
    expect(p2.decks[1]).toBe(B);
  });

  it("n'applique le side que contre le trio prévu", () => {
    const plan: SidePlan = { [trioKey(["x", "y", "z"])]: { entrees: ["u10"], sorties: ["prog"] } };
    expect(gameSetup([A, B], [plan, null], 2).decks[0]).toBe(A);
    expect(applySide(A, undefined)).toBe(A);
  });

  it("convertit les plans du side en échanges par trio", () => {
    const plans = [
      { adversaire: "B", legends: ["m3", "m1", "m2"], poids: 1, echanges: [{ i: "u10", o: "prog", g: 3 }] },
      { adversaire: "C", legends: ["l1", "l2", "l3"], poids: 1, echanges: [] },
    ];
    expect(toSidePlan(plans)).toEqual({ "m1+m2+m3": { entrees: ["u10"], sorties: ["prog"] } });
  });

  it("joue un match complet de façon reproductible", () => {
    const a = playMatch(CTX, [A, B], 42, [IA, IA], { first: 0 });
    const b = playMatch(CTX, [A, B], 42, [IA, IA], { first: 0 });
    expect(a.games.map((x) => [x.winner, x.first, x.turns])).toEqual(b.games.map((x) => [x.winner, x.first, x.turns]));
    expect(a.winner).toBe(b.winner);
    expect(a.games.length).toBeGreaterThanOrEqual(2);
    expect(a.games.length).toBeLessThanOrEqual(3);
    expect(a.games[0].first).toBe(0);
    for (let k = 1; k < a.games.length; k++) expect(a.games[k].first).toBe(nextFirst(a.games[k - 1].first, a.games[k - 1].winner, perdantCommence()));
  });

  it("donne taux de matchs, partie 1 et parties 2-3", () => {
    const ms = [
      { winner: 0 as const, games: [{ winner: 0 }, { winner: 0 }] },
      { winner: 1 as const, games: [{ winner: 1 }, { winner: 0 }, { winner: 1 }] },
    ] as Parameters<typeof colonnesBo3>[0];
    expect(tauxParties(ms, "partie1")).toBe(0.5);
    expect(tauxParties(ms, "parties23")).toBeCloseTo(2 / 3);
    expect(colonnesBo3(ms)).toEqual({ matchs: 2, victoires: 50, partie_1: 50, parties_2_3: 66.7 });
    expect(matchsPour(100)).toBe(40);
  });
});
