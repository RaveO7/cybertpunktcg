import { describe, expect, it } from "vitest";
import { activeNavMatch } from "@/components/header/active-nav-match";

const main = ["/", "/cards", "/investissement", "/decks", "/tournois", "/comment-jouer"];

describe("activeNavMatch", () => {
  it("allume l'onglet de la page exacte", () => {
    expect(activeNavMatch("/decks", main)).toBe("/decks");
    expect(activeNavMatch("/", main)).toBe("/");
  });

  it("allume l'onglet parent sur une sous-page", () => {
    expect(activeNavMatch("/decks/meta", main)).toBe("/decks");
    expect(activeNavMatch("/tournois/abc123", main)).toBe("/tournois");
  });

  it("n'allume pas l'accueil ni un faux préfixe", () => {
    expect(activeNavMatch("/parametres", main)).toBeNull();
    expect(activeNavMatch("/decksx", main)).toBeNull();
  });

  it("préfère le préfixe le plus long", () => {
    const shared = ["/classeur/t", "/classeur/t/cartes"];
    expect(activeNavMatch("/classeur/t/cartes", shared)).toBe("/classeur/t/cartes");
    expect(activeNavMatch("/classeur/t", shared)).toBe("/classeur/t");
  });
});
