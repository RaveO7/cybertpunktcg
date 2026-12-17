import { describe, expect, it } from "vitest";
import { createGame, legalActions, mulberry32, newUnit, startTurn } from "../../scripts/simulateur/engine";
import { greedyAgent } from "../../scripts/simulateur/ia";
import { assumedList, echantillonner, INCONNUE, publicCards, type InfoContext, type Prior } from "../../scripts/simulateur/information";
import type { CardDef, GameState } from "../../scripts/simulateur/types";

function card(code: string, type: CardDef["type"], color: string, extra: Partial<CardDef> = {}): CardDef {
  return { code, name: code, type, color, cost: type === "Legend" ? null : 2, power: 3, ram: 1, sell: true, tags: [], blocker: false, quick: false, goSolo: false, adrenaline: false, text: "", playable: true, ...extra };
}

const DEFS = new Map(
  [
    card("rl1", "Legend", "Red"),
    card("rl2", "Legend", "Red"),
    card("rl3", "Legend", "Red"),
    card("rl4", "Legend", "Red"),
    card("bl1", "Legend", "Blue"),
    card("bl2", "Legend", "Blue"),
    card("bl3", "Legend", "Blue"),
    card("r1", "Unit", "Red"),
    card("r2", "Unit", "Red"),
    card("r3", "Program", "Red"),
    card("b1", "Unit", "Blue"),
    card("b2", "Unit", "Blue"),
    card("bx", "Unit", "Blue", { playable: false }),
  ].map((d) => [d.code, d]),
);

const RED = { name: "rouge", legends: ["rl1", "rl2", "rl3"], cards: Array.from({ length: 40 }, (_, i) => ["r1", "r2", "r3"][i % 3]) };
const BLUE = { name: "bleu", legends: ["bl1", "bl2", "bl3"], cards: Array.from({ length: 40 }, (_, i) => (i % 2 ? "b1" : "b2")) };
const PRIORS: Prior[] = [
  { legends: RED.legends, cards: RED.cards, weight: 3 },
  { legends: ["rl1", "rl2", "rl4"], cards: Array.from({ length: 40 }, () => "r2"), weight: 1 },
];

function game(): GameState {
  const a = greedyAgent();
  return createGame(DEFS, [BLUE, RED], [a, a], mulberry32(5), { first: 0 });
}

const sorted = (xs: string[]) => xs.slice().sort();

describe("information cachée", () => {
  it("garde les cartes publiques et le nombre de cartes cachées", () => {
    const g = game();
    const them = g.players[1];
    them.trash.push(them.deck.pop() as string);
    them.field.push(newUnit(g, them.deck.pop() as string));
    them.legends[0].faceUp = true;
    const c = echantillonner(g, 0, { knowledge: INCONNUE, priors: PRIORS }, mulberry32(1));
    expect(c.players[1].trash).toEqual(them.trash);
    expect(c.players[1].field.map((u) => u.code)).toEqual(them.field.map((u) => u.code));
    expect(c.players[1].legends[0].code).toBe(them.legends[0].code);
    expect(c.players[1].hand).toHaveLength(them.hand.length);
    expect(c.players[1].deck).toHaveLength(them.deck.length);
    // Ma propre main est connue, mon deck seulement remélangé.
    expect(c.players[0].hand).toEqual(g.players[0].hand);
    expect(sorted(c.players[0].deck)).toEqual(sorted(g.players[0].deck));
  });

  it("tire la main adverse de la liste connue, moins les cartes vues", () => {
    const g = game();
    const them = g.players[1];
    // Main réelle volontairement hors liste : elle ne doit jamais apparaître dans l'échantillon.
    them.hand = ["b1", "b1", "b1", "b1", "b1", "b1"];
    them.trash = ["r3", "r3", "r3", "r3", "r3", "r3", "r3", "r3", "r3", "r3", "r3", "r3", "r3"];
    const info: InfoContext = { knowledge: { kind: "connue", liste: RED }, priors: [] };
    for (let s = 0; s < 20; s++) {
      const c = echantillonner(g, 0, info, mulberry32(s));
      const hidden = [...c.players[1].hand, ...c.players[1].deck];
      expect(hidden.every((x) => RED.cards.includes(x))).toBe(true);
      // Les 13 « r3 » de la liste sont tous en défausse : aucun n'est caché.
      expect(hidden).not.toContain("r3");
    }
  });

  it("en liste inconnue, ne garde que les decks méta compatibles avec les Legends révélées", () => {
    const g = game();
    g.players[1].legends.forEach((l) => (l.faceUp = l.code === "rl3"));
    const info: InfoContext = { knowledge: INCONNUE, priors: PRIORS };
    for (let s = 0; s < 30; s++) expect(assumedList(g, 0, info, mulberry32(s)).legends).toContain("rl3");
  });

  it("préfère les decks méta qui contiennent les cartes vues", () => {
    const g = game();
    g.players[1].trash = ["r3"];
    const info: InfoContext = { knowledge: INCONNUE, priors: PRIORS };
    for (let s = 0; s < 30; s++) expect(assumedList(g, 0, info, mulberry32(s)).cards).toContain("r3");
  });

  it("se replie sur les cartes jouables des couleurs vues", () => {
    const g = game();
    g.players[1].trash = ["b2"];
    const c = echantillonner(g, 0, { knowledge: INCONNUE, priors: PRIORS }, mulberry32(2));
    const hidden = [...c.players[1].hand, ...c.players[1].deck];
    expect(hidden.length).toBeGreaterThan(0);
    expect(new Set(hidden)).toEqual(new Set(["b1", "b2"]));
  });

  it("remplace les Legends face cachée par des Legends non révélées", () => {
    const g = game();
    const them = g.players[1];
    them.legends[0].faceUp = true;
    const shown = them.legends[0].code;
    for (let s = 0; s < 20; s++) {
      const c = echantillonner(g, 0, { knowledge: { kind: "connue", liste: RED }, priors: [] }, mulberry32(s));
      const hiddenCodes = c.players[1].legends.slice(1).map((l) => l.code);
      expect(hiddenCodes).not.toContain(shown);
      expect(new Set(hiddenCodes).size).toBe(2);
      for (const code of hiddenCodes) expect(RED.legends).toContain(code);
    }
  });

  it("ne voit ni la main ni le deck adverses réels", () => {
    const g = game();
    const g2 = game();
    g2.players[1].hand = g2.players[1].hand.map(() => "r1");
    const info: InfoContext = { knowledge: { kind: "connue", liste: RED }, priors: [] };
    const a = echantillonner(g, 0, info, mulberry32(7));
    const b = echantillonner(g2, 0, info, mulberry32(7));
    expect(a.players[1].hand).toEqual(b.players[1].hand);
    expect(a.players[1].deck).toEqual(b.players[1].deck);
  });

  it("est reproductible", () => {
    const g = game();
    const info: InfoContext = { knowledge: INCONNUE, priors: PRIORS };
    expect(echantillonner(g, 0, info, mulberry32(3)).players[1].hand).toEqual(echantillonner(g, 0, info, mulberry32(3)).players[1].hand);
  });

  it("l'IA rapide décide pareil quelle que soit la main adverse réelle", () => {
    const info: InfoContext = { knowledge: { kind: "connue", liste: RED }, priors: [] };
    const decide = (hand: string[]) => {
      const g = game();
      g.players[1].hand = hand;
      startTurn(g);
      g.rng = mulberry32(11);
      return greedyAgent({}, info).chooseMain(g, 0, legalActions(g));
    };
    expect(decide(["r1", "r1", "r1", "r1", "r1", "r1"])).toBe(decide(["r3", "r3", "r3", "r3", "r3", "r3"]));
  });

  it("relève les cartes publiques de l'adversaire", () => {
    const g = game();
    g.players[1].trash = ["r1"];
    expect(publicCards(g, 0).cards).toEqual(["r1"]);
  });
});
