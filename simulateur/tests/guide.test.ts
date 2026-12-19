import { describe, expect, it } from "vitest";
import { analyse, own, perTurn, profile, reperes } from "../src/guide/analyses";
import { SANS_PLAFOND } from "../src/etude/commun";
import { ownedAllowed } from "../src/recherche/regles";
import { choisirDeck, deckDepuisLignes, rechercheDepuisLien } from "../src/guide/charger-deck";
import { exemplairesManquants, lireRetraits } from "../src/guide/completer";
import { interetParCarte } from "../src/guide/mains";
import type { Result } from "../src/pool";
import type { CardDef, GameEvent } from "../src/types";

function card(code: string, type: CardDef["type"], cost: number | null, power: number, extra: Partial<CardDef> = {}): CardDef {
  return { code, name: code.toUpperCase(), type, color: "Red", cost, power, ram: 1, sell: type !== "Unit", tags: [], blocker: false, quick: false, goSolo: false, adrenaline: false, text: "", playable: true, ...extra };
}

const DEFS = new Map(
  [card("leg", "Legend", 6, 0, { goSolo: true }), card("leg2", "Legend", null, 0), card("u1", "Unit", 2, 3), card("u2", "Unit", 4, 6), card("prog", "Program", 1, 0), card("opp", "Unit", 3, 5)].map((c) => [c.code, c]),
);
const DECK = { name: "test", legends: ["leg", "leg2"], cards: ["u1", "u1", "u2", "prog"] };

function game(winner: 0 | 1, events: GameEvent[], opening: string[]): Result {
  return { winner, first: 0, turns: 12, opening: [opening, []], initial: [opening, []], mulligan: [false, false], events, gigs: winner === 0 ? [7, 2] : [2, 7] };
}

const GAMES: Result[] = [
  game(0, [{ t: "draw", p: 0, code: "u2", turn: 1 }, { t: "play", p: 0, code: "u2", turn: 3 }, { t: "steal", p: 0, code: "u2", turn: 3, n: 2 }, { t: "solo", p: 0, code: "leg", turn: 7 }], ["u1", "u2"]),
  game(1, [{ t: "play", p: 0, code: "u1", turn: 1 }, { t: "steal", p: 1, code: "opp", turn: 2, n: 3 }], ["u1", "prog"]),
];

describe("choisirDeck", () => {
  const decks = [{ name: "Opti Smasher" }, { name: "Smasher" }, { name: "Padre V" }];
  it("préfère le nom exact, sinon un seul nom proche", () => {
    expect(choisirDeck(decks, "smasher")).toEqual({ status: "ok", deck: { name: "Smasher" } });
    expect(choisirDeck(decks, "padre")).toEqual({ status: "ok", deck: { name: "Padre V" } });
  });
  it("refuse une recherche ambiguë ou sans résultat", () => {
    expect(choisirDeck([{ name: "A Smasher" }, { name: "B Smasher" }], "smasher").status).toBe("error");
    expect(choisirDeck(decks, "judy").status).toBe("error");
  });
  it("départage deux decks du même nom par leur identifiant", () => {
    const homonymes = [
      { name: "Adam Smasher / Padre / V", id: "a1" },
      { name: "Adam Smasher / Padre / V", id: "b2" },
      { name: "Opti Adam Smasher / Padre / V", id: "c3" },
    ];
    const r = choisirDeck(homonymes, "Adam Smasher / Padre / V");
    expect(r.status === "error" && r.message).toMatch(/id a1.*id b2/);
    expect(r.status === "error" && r.message).not.toMatch(/c3/);
    expect(choisirDeck(homonymes, "b2")).toEqual({ status: "ok", deck: homonymes[1] });
  });
});

describe("deckDepuisLignes", () => {
  it("sépare les Legends et développe les quantités", () => {
    const d = deckDepuisLignes("x", [
      { quantity: 1, card: { code: "leg", cardType: "Legend" } },
      { quantity: 2, card: { code: "u1", cardType: "Unit" } },
    ]);
    expect(d).toEqual({ name: "x", legends: ["leg"], cards: ["u1", "u1"] });
  });
});

describe("analyses du guide", () => {
  it("compte les tours propres de chaque joueur", () => {
    // Le premier joueur joue les tours globaux impairs, le second les pairs.
    expect([1, 3, 5].map((t) => own(t, 0, 0))).toEqual([1, 2, 3]);
    expect([2, 4, 6].map((t) => own(t, 0, 1))).toEqual([1, 2, 3]);
  });

  it("choisit les Units clés par impact et les Legends à Go Solo", () => {
    const rep = reperes(DEFS, DECK, GAMES);
    expect(rep.unitsCles[0]).toBe("u2");
    expect(rep.goSolo).toEqual(["leg"]);
  });

  it("attribue les vols, les menaces et le bilan", () => {
    const rep = reperes(DEFS, DECK, GAMES);
    const a = analyse(DEFS, DECK, GAMES, rep);
    expect(a.bilan).toMatchObject({ parties: 2, victoires: 50 });
    expect(a.voleurs[0]).toMatchObject({ carte: "U2", nombre: 2, part: 100 });
    expect(a.menaces[0]).toMatchObject({ carte: "OPP", nombre: 3 });
    expect(a.finisseurs[0]).toMatchObject({ carte: "U2", nombre: 1 });
  });

  it("résume le profil et le tour par tour", () => {
    const rep = reperes(DEFS, DECK, GAMES);
    const p = profile(DEFS, GAMES, rep);
    expect(p).toMatchObject({ victoires: 50, gigs_voles_par_partie: 1, gigs_perdus_par_partie: 1.5, go_solo: 50, unit_cle_jouee: 50 });
    const t1 = perTurn(DEFS, GAMES).find((r) => r.tour === 1 && r.issue === "perdues");
    expect(t1).toMatchObject({ units_posees: 1, gigs_perdus_ensuite: 3 });
  });
});

describe("interetParCarte", () => {
  it("compte une carte dont le nom contient une virgule comme une seule carte", () => {
    const defs = new Map([...DEFS, ["tm", card("tm", "Program", 2, 0, { name: "Three Mouths, One Desire" })]]);
    const cartes = interetParCarte(defs, [
      { codes: ["tm", "u1", "u1"], ecart_pts: 10 },
      { codes: ["u2", "prog"], ecart_pts: -10 },
    ]);
    expect(cartes.map((c) => c.carte)).toEqual(["Three Mouths, One Desire", "U1", "U2", "PROG"]);
    expect(cartes[0]).toEqual({ carte: "Three Mouths, One Desire", mains: 1, interet_garder_pts: 10 });
  });
});

describe("ownedAllowed", () => {
  const defs = new Map(
    [card("cb-leg", "Legend", null, 0, { ram: 3 }), card("cb-a", "Unit", 2, 3), card("cb-b", "Unit", 3, 4), card("cb-c", "Program", 1, 0)].map((c) => [c.code, c]),
  );
  const deck = { name: "t", legends: ["cb-leg"], cards: ["cb-a"] };
  it("propose toutes les cartes jouables sans collection", () => {
    expect(ownedAllowed(defs, deck.legends, SANS_PLAFOND)).toEqual(["cb-a", "cb-b", "cb-c"]);
  });
  it("écarte les cartes que le joueur ne possède pas", () => {
    const possede: Record<string, number> = { "cb-a": 2, "cb-c": 1 };
    expect(ownedAllowed(defs, deck.legends, (c) => possede[c] ?? 0)).toEqual(["cb-a", "cb-c"]);
  });
});

describe("deck à compléter avec la collection", () => {
  it("lit l'identifiant d'un lien de l'app, laisse un nom tel quel", () => {
    expect(rechercheDepuisLien("https://cybertpunktcg.vercel.app/en/decks/meta/cmxebagrr0001lc08i8whbk92")).toBe("cmxebagrr0001lc08i8whbk92");
    expect(rechercheDepuisLien("  Dexter / Saburo / Smasher ")).toBe("Dexter / Saburo / Smasher");
  });

  it("compte les exemplaires au-delà de la collection", () => {
    const d = { name: "d", legends: [], cards: ["a", "a", "b", "b", "b", "c"] };
    const possede: Record<string, number> = { a: 2, b: 1 };
    expect(exemplairesManquants(d, (c) => possede[c] ?? 0)).toEqual({ b: 2, c: 1 });
    expect(exemplairesManquants(d, SANS_PLAFOND)).toEqual({});
  });

  it("lit les cartes à retirer par leur nom, sans casse ni ponctuation", () => {
    const defs = new Map([
      ["cb-ps", { name: "Pyramid Song" }],
      ["cb-tf", { name: "Towerfall" }],
      ["cb-noc", { name: "Nocturne OP55 N1" }],
    ]) as unknown as Parameters<typeof lireRetraits>[2];
    const d = { name: "d", legends: [], cards: ["cb-ps", "cb-ps", "cb-tf", "cb-tf", "cb-tf", "cb-noc"] };
    expect(lireRetraits("1 Pyramid Song; 3 towerfall; nocturne op55n1", d, defs)).toEqual({ status: "ok", retraits: { "cb-ps": 1, "cb-tf": 3, "cb-noc": 1 } });
    expect(lireRetraits("3 Pyramid Song", d, defs).status).toBe("error");
    expect(lireRetraits("1 Riot Shield", d, defs).status).toBe("error");
  });
});
