import { describe, expect, it } from "vitest";
import {
  applyAction,
  createGame,
  fight,
  legalActions,
  mulberry32,
  newUnit,
  resolveAttackNow,
  runAttack,
  startTurn,
} from "../../scripts/simulateur/engine";
import { DEFAULT_WEIGHTS, greedyAgent } from "../../scripts/simulateur/ia";
import type { CardDef, GameState } from "../../scripts/simulateur/types";

function card(code: string, type: CardDef["type"], cost: number | null, power: number, extra: Partial<CardDef> = {}): CardDef {
  return { code, name: code, type, color: "Red", cost, power, ram: 1, sell: type !== "Unit", tags: [], blocker: false, quick: false, goSolo: false, adrenaline: false, text: "", playable: true, ...extra };
}

const DEFS = new Map(
  [
    card("l1", "Legend", null, 0),
    card("l2", "Legend", null, 0),
    card("l3", "Legend", null, 0),
    card("u5", "Unit", 4, 5),
    card("u10", "Unit", 6, 10),
    card("blk", "Unit", 3, 3, { blocker: true }),
    card("prog", "Program", 1, 0),
  ].map((d) => [d.code, d]),
);

const DECK = { name: "test", legends: ["l1", "l2", "l3"], cards: Array.from({ length: 40 }, (_, i) => (i % 2 ? "u5" : "prog")) };

function game(): GameState {
  const a = greedyAgent();
  return createGame(DEFS, [DECK, DECK], [a, a], mulberry32(1), { first: 0 });
}

function place(g: GameState, p: 0 | 1, code: string) {
  const u = newUnit(g, code);
  u.lag = false;
  u.fresh = false;
  g.players[p].field.push(u);
  return u;
}

describe("moteur du simulateur", () => {
  it("vole 1 Gig sous 10 de puissance, 2 à partir de 10", () => {
    const g = game();
    g.players[1].gigs = [1, 2, 3].map((value) => ({ sides: 6, value }));
    const small = place(g, 0, "u5");
    const big = place(g, 0, "u10");
    runAttack(g, 0, small.uid, null);
    expect(g.players[0].gigs).toHaveLength(1);
    runAttack(g, 0, big.uid, null);
    expect(g.players[0].gigs).toHaveLength(3);
    expect(g.players[1].gigs).toHaveLength(0);
  });

  it("en combat la plus forte détruit l'autre, une égalité détruit les deux", () => {
    const g = game();
    const a = place(g, 0, "u10");
    const d = place(g, 1, "u5");
    expect(fight(g, 0, a, 1, d)).toEqual({ attackerDied: false, defenderDied: true });
    const a2 = place(g, 0, "u5");
    const d2 = place(g, 1, "u5");
    expect(fight(g, 0, a2, 1, d2)).toEqual({ attackerDied: true, defenderDied: true });
  });

  it("les poids de réaction décident du blocage, sans toucher aux poids des actions", () => {
    const g = game();
    g.players[1].gigs = [{ sides: 6, value: 3 }];
    const a = place(g, 0, "u5");
    const b = place(g, 1, "blk");
    g.attack = { attacker: 0, unitUid: a.uid, targetUid: null, redirected: false, stealMinus: 0 };
    const reactions = [{ k: "pass" as const }, { k: "block" as const, uid: b.uid }];
    // Garder ses Units vaut plus qu'un Gig : on laisse passer ; poids par défaut : on bloque.
    const keepUnits = DEFAULT_WEIGHTS.map((w, i) => (i === 6 ? 100 : w));
    expect(greedyAgent().chooseReaction(g, 1, reactions)).toBe(1);
    expect(greedyAgent({ reactionWeights: keepUnits }).chooseReaction(g, 1, reactions)).toBe(0);
  });

  it("un bloqueur redirige l'attaque : combat, aucun Gig volé", () => {
    const g = game();
    g.players[1].gigs = [{ sides: 6, value: 3 }];
    const a = place(g, 0, "u5");
    const b = place(g, 1, "blk");
    g.attack = { attacker: 0, unitUid: a.uid, targetUid: b.uid, redirected: true, stealMinus: 0 };
    resolveAttackNow(g);
    expect(g.players[1].gigs).toHaveLength(1);
    expect(g.players[1].field).toHaveLength(0);
  });

  it("commencer son tour avec 7 Gigs fait gagner", () => {
    const g = game();
    g.players[0].gigs = Array.from({ length: 7 }, () => ({ sides: 6, value: 1 }));
    startTurn(g);
    expect(g.winner).toBe(0);
  });

  it("vendre donne un Eddie, une fois par tour", () => {
    const g = game();
    g.players[0].hand = ["prog", "prog"];
    applyAction(g, { k: "sell", code: "prog" });
    expect(g.players[0].eddies).toBe(1);
    expect(legalActions(g).some((a) => a.k === "sell")).toBe(false);
  });
});
