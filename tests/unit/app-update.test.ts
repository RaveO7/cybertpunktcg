import { describe, expect, it } from "vitest";
import { needsReload } from "@/lib/client/app-update";

describe("needsReload", () => {
  it("recharge quand le serveur annonce une autre version que le JS", () => {
    expect(needsReload("aaa", "bbb", null)).toBe(true);
  });

  it("ne fait rien quand l'app est déjà à jour", () => {
    expect(needsReload("aaa", "aaa", null)).toBe(false);
  });

  it("ne recharge pas deux fois pour la même version (pas de boucle)", () => {
    expect(needsReload("aaa", "bbb", "bbb")).toBe(false);
  });

  it("recharge de nouveau pour une version plus récente encore", () => {
    expect(needsReload("aaa", "ccc", "bbb")).toBe(true);
  });
});
