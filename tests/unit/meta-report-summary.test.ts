import { describe, expect, it } from "vitest";
import {
  archetypeKey,
  compareArchetypes,
  reportTitle,
  summarizeArchetypes,
  topCards,
  type ReportLine,
  type ReportRow,
} from "../../src/lib/meta-decks/report-summary";

const legend = (name: string) => ({ cardId: name, name, color: null, imagePath: null });
const card = (id: string, quantity: number, extra: Partial<ReportLine> = {}): ReportLine => ({
  card: { id, slug: id, name: id.toUpperCase() },
  quantity,
  sideboard: false,
  legend: false,
  ...extra,
});

function row(placement: number, legends: string[], lines: ReportLine[] = []): ReportRow {
  return { deckId: `d${placement}`, placement, legends: legends.map(legend), lines, stats: null };
}

describe("archétypes d'un rapport", () => {
  it("la clé ne dépend pas de l'ordre des Legends", () => {
    expect(archetypeKey([legend("V"), legend("Adam Smasher"), legend("Saburo")])).toBe("Adam Smasher / Saburo / V");
  });

  it("un archétype joué deux fois apparaît une fois, avec sa meilleure place", () => {
    const archetypes = summarizeArchetypes([
      row(1, ["A", "B", "C"]),
      row(2, ["D", "E", "F"]),
      row(5, ["F", "E", "D"]),
    ]);
    expect(archetypes.map(({ key, decks, bestPlacement }) => ({ key, decks, bestPlacement }))).toEqual([
      { key: "A / B / C", decks: 1, bestPlacement: 1 },
      { key: "D / E / F", decks: 2, bestPlacement: 2 },
    ]);
  });
});

describe("cartes les plus jouées", () => {
  it("compte les decks et la moyenne d'exemplaires", () => {
    const rows = Array.from({ length: 10 }, (_, index) => row(index + 1, ["A", "B", "C"], index < 6 ? [card("x", 3)] : index < 8 ? [card("x", 2)] : []));
    expect(topCards(rows, 5)).toEqual([{ cardId: "x", slug: "x", name: "X", decks: 8, averageCopies: 2.75 }]);
  });

  it("ignore le sideboard, les Legends et les cartes inconnues", () => {
    const rows = [
      row(1, ["A"], [
        card("side", 2, { sideboard: true }),
        card("leg", 1, { legend: true }),
        { card: null, quantity: 3, sideboard: false, legend: false },
        card("main", 1),
      ]),
    ];
    expect(topCards(rows, 5).map((top) => top.cardId)).toEqual(["main"]);
  });

  it("classe par nombre de decks, puis exemplaires, puis nom, et respecte la limite", () => {
    const rows = [row(1, ["A"], [card("b", 2), card("a", 2), card("c", 3)]), row(2, ["A"], [card("c", 1)])];
    expect(topCards(rows, 2).map((top) => top.cardId)).toEqual(["c", "a"]);
  });
});

describe("évolution depuis le rapport précédent", () => {
  const previous = summarizeArchetypes([row(1, ["A", "B", "C"]), row(2, ["D", "E", "F"]), row(3, ["G", "H", "I"])]);
  const current = summarizeArchetypes([row(1, ["D", "E", "F"]), row(2, ["A", "B", "C"]), row(3, ["J", "K", "L"]), row(4, ["G", "H", "I"]), row(5, ["G", "H", "I"])]);

  it("signale les archétypes nouveaux, sortis et déplacés", () => {
    const evolution = compareArchetypes(current, previous);
    expect(evolution.entered.map((a) => a.key)).toEqual(["J / K / L"]);
    expect(evolution.left).toEqual([]);
    expect(evolution.moved.map(({ archetype, from, to }) => [archetype.key, from, to])).toEqual([
      ["D / E / F", 2, 1],
      ["A / B / C", 1, 2],
      ["G / H / I", 3, 4],
    ]);
  });

  it("un archétype absent du rapport suivant est sorti", () => {
    const evolution = compareArchetypes(summarizeArchetypes([row(1, ["A", "B", "C"])]), previous);
    expect(evolution.left.map((a) => a.key)).toEqual(["D / E / F", "G / H / I"]);
    expect(evolution.moved).toEqual([]);
  });
});

describe("titre d'un rapport", () => {
  const weekly = ({ week, year }: { week: number; year: number }) => `Semaine ${week} — ${year}`;

  it("top hebdo : numéro de semaine et année tirés du slug", () => {
    expect(reportTitle({ slug: "weekly-meta-2026-w48", name: "Week 48" }, weekly)).toBe("Semaine 48 — 2026");
  });

  it("autre rapport : nom de l'événement", () => {
    expect(reportTitle({ slug: "season-1", name: "Season-1 report" }, weekly)).toBe("Season-1 report");
  });
});
