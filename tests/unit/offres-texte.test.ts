import { describe, expect, it } from "vitest";
import type { Product } from "../../scripts/offres/catalogue";
import { alerts, copies, lotSize, matchCard, matchSealed } from "../../scripts/offres/texte";

function product(name: string, subname: string | null, number: string, setCode: string, trend: number, more: Partial<Product> = {}): Product {
  return { id: `${setCode}-${number}-${name}`, image: null, name, subname, localizedName: null, number, set: setCode, setCode, language: "en", rarity: "Rare", prices: { trend, low: null, avg30: null }, ...more };
}

const PRODUCTS = [
  product("Adam Smasher", "Metal Over Meat", "041", "welcometonightcityretail", 1),
  product("Adam Smasher", "Metal Over Meat", "β041", "welcometonightcitybeta", 1.2),
  product("Adam Smasher", "Metal Over Meat", "β141", "welcometonightcitybeta", 140, { rarity: "Iconic Legend" }),
  product("Detonate", null, "031", "welcometonightcityretail", 0.05),
  product("Reboot Optics", null, "020", "welcometonightcityretail-fr", 0.06, { language: "fr", localizedName: "Redémarrage d'Optiques" }),
  product("Welcome to Night City - Beta Booster Box", null, "904791", "sealed-booster-boxes", 274),
  product("Welcome to Night City - Retail Booster Box", null, "907977", "sealed-booster-boxes", 107),
  product("Welcome to Night City - Beta Booster", null, "904792", "sealed-boosters", 11),
];
const numberOf = (title: string) => matchCard(title, PRODUCTS).candidates[0]?.number;

describe("matchCard", () => {
  it("retrouve le tirage par son numéro bêta", () => {
    expect(numberOf("Cyberpunk TCG Adam Smasher B141 Beta Iconic Legend")).toBe("β141");
    expect(numberOf("Adam Smasher β041")).toBe("β041");
    expect(matchCard("Adam Smasher B141", PRODUCTS).sure).toBe(true);
  });
  it("prend l'édition Retail quand rien ne dit bêta", () => {
    expect(numberOf("Adam Smasher Metal over Meat cyberpunk")).toBe("041");
  });
  it("lit un nom français et un numéro sans zéro", () => {
    expect(numberOf("Redémarrage d'Optiques n°20 - commun FR")).toBe("020");
  });
  it("reste incertain quand le titre laisse des prix très différents", () => {
    expect(matchCard("Adam Smasher beta cyberpunk", PRODUCTS).sure).toBe(false);
  });
  it("ne trouve rien dans un titre muet", () => {
    expect(matchCard("Cyberpunk TCG", PRODUCTS)).toEqual({ candidates: [], sure: false });
  });
});

describe("matchSealed", () => {
  it("36 boosters désignent le display bêta, un seul exemplaire", () => {
    expect(matchSealed("display", "Display Cyberpunk TCG 36 boosters", "", PRODUCTS)).toMatchObject({ quantity: 1, boosters: 36, sure: true, product: { number: "904791" } });
  });
  it("sans édition, la moins chère et une confiance basse", () => {
    expect(matchSealed("display", "Display cyberpunk", "", PRODUCTS)).toMatchObject({ sure: false, product: { number: "907977" } });
  });
  it("ne cote pas un carton de kits", () => {
    expect(matchSealed("kit", "Case de kit AP français", "", PRODUCTS)).toBeNull();
  });
  it("compte les boosters", () => {
    expect(matchSealed("booster", "Cyberpunk TCG 5 boosters bêta english", "", PRODUCTS)).toMatchObject({ quantity: 5, boosters: 5 });
  });
});

describe("quantités et alertes", () => {
  it("compte les exemplaires", () => {
    expect([copies("3x Detonate"), copies("Detonate x2"), copies("Playset Detonate"), copies("Detonate")]).toEqual([3, 2, 3, 1]);
  });
  it("lit la taille d'un lot, pas l'année 2077", () => {
    expect(lotSize("Lot de 48 cartes Cyberpunk", "")).toBe(48);
    expect(lotSize("Cyberpunk 2077 cartes", "")).toBeNull();
  });
  it("signale une réservation du titre", () => {
    expect(alerts("Lot de cartes tcg cyberpunk pour cédric", "")).toContain("reservee");
    expect(alerts("Detonate", "réservé aux connaisseurs")).not.toContain("reservee");
  });
});
