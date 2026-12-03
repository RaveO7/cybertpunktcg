import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { kindNameVariants, nameMatchesKind } from "@/lib/tournament/event-kind";

describe("type d'événement d'après le nom", () => {
  it("reconnaît les noms relevés dans la source, toutes casses", () => {
    assert.ok(nameMatchesKind("NIGHT CITY BRAWL 30-11", "brawl"));
    assert.ok(nameMatchesKind("Arawaka Brawl (Waka Tonsak Branch)", "brawl"));
    assert.ok(nameMatchesKind("Night City Showdown - El Núcleo", "showdown"));
    assert.ok(nameMatchesKind("Pre-Release Edgerunners Burn Bright", "prerelease"));
    assert.ok(nameMatchesKind("prerelease Edgerunners", "prerelease"));
    assert.ok(!nameMatchesKind("Cyberpunk TCG Retail Release Weekly Local Event", "prerelease"));
    assert.ok(!nameMatchesKind("Night City Showdown", "brawl"));
    assert.ok(nameMatchesKind("Kelpie City Brawl - WTNC Gauntlet", "gauntlet"));
    assert.ok(nameMatchesKind("Cyberpunk TCG - League Tournament 4/12 - SKG", "league"));
    assert.ok(nameMatchesKind("Ligue Cyberpunk 01/12/26", "league"));
    assert.ok(nameMatchesKind("store tournament tappa di lega dicembre", "league"));
    assert.ok(nameMatchesKind("Store tournament settimanale - tappa lega", "league"));
    assert.ok(!nameMatchesKind("Mulligan Grind Weekly Play", "league"));
    assert.ok(!nameMatchesKind("Night City Showdown @ Legacy Games", "league"));
    assert.ok(!nameMatchesKind("Night City Brawl TCG Legacy: Torneo Domingo", "league"));
    assert.ok(nameMatchesKind("(Retail) Casual-Abend", "casual"));
  });

  it("variantes de casse cherchées en base", () => {
    assert.deepEqual(kindNameVariants("brawl"), ["brawl", "Brawl", "BRAWL"]);
    const pre = kindNameVariants("prerelease");
    for (const variant of ["Pre-Release", "Pre-release", "PRE-RELEASE", "Prerelease", "Avant-Première", "Avant-première"]) assert.ok(pre.includes(variant), variant);
  });
});
