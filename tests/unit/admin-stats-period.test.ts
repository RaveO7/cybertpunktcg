import { describe, expect, it } from "vitest";
import { periodDays, periodEnding, variation } from "../../src/lib/admin-stats/period";

const now = new Date("2026-12-05T10:00:00Z");

describe("periodEnding", () => {
  it("couvre les N derniers jours et la période précédente de même durée", () => {
    const period = periodEnding(7, now);
    expect(period.start.toISOString()).toBe("2026-11-28T10:00:00.000Z");
    expect(period.previousStart.toISOString()).toBe("2026-11-21T10:00:00.000Z");
    expect(period.end).toBe(now);
  });
});

describe("periodDays", () => {
  it("liste chaque jour UTC de la période, sans trou ni doublon", () => {
    const days = periodDays(periodEnding(7, now));
    expect(days).toEqual(["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(periodDays(periodEnding(90, now))).toHaveLength(91);
  });
});

describe("variation", () => {
  it("donne la variation en pour cent, null sans base", () => {
    expect(variation({ current: 15, previous: 10 })).toBe(50);
    expect(variation({ current: 5, previous: 10 })).toBe(-50);
    expect(variation({ current: 3, previous: 0 })).toBeNull();
  });
});
