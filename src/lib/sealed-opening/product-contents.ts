import { isSealedSetCode } from "@/lib/reference-data";
import type { CatalogDTO, PrintingDTO } from "@/lib/types";

/**
 * Extensions dont un produit scellé contient les cartes, par nom canonique du produit (le catalogue ne relie pas
 * un produit à ses cartes). Boîtes et caisses : aussi les box toppers. Decks de démo : listes vérifiées carte à
 * carte (The Heist = Merc, Embracing Power = Arasaka). Produit absent : pas de liste, recherche dans tout le catalogue.
 */
const CONTENT_SETS: Record<string, readonly string[]> = {
  "Welcome to Night City - Retail Booster": ["welcometonightcityretail"],
  "Welcome to Night City - Retail Booster Box": ["welcometonightcityretail", "boxtoppersretail"],
  "Welcome to Night City - Retail 6 Booster Box Case": ["welcometonightcityretail", "boxtoppersretail"],
  "Welcome to Night City - Beta Booster": ["welcometonightcitybeta"],
  "Welcome to Night City - Beta Booster Box": ["welcometonightcitybeta", "boxtoppersbeta"],
  "Welcome to Night City - Beta 6 Booster Box Case": ["welcometonightcitybeta", "boxtoppersbeta"],
  "Pre-Release Retail Kit": ["prereleaseretail", "welcometonightcityretail"],
  "Pre-Release Beta Kit": ["prereleasebeta", "welcometonightcitybeta"],
  "Alpha Kit": ["alphakit"],
  "The Heist - Retail Starter Deck": ["theheistretailstarterdeck"],
  "The Heist - Beta Starter Deck": ["theheistbetastarterdeck"],
  "Embracing Power - Retail Starter Deck": ["embracingpowerretailstarterdeck"],
  "Embracing Power - Beta Starter Deck": ["embracingpowerbetastarterdeck"],
  "The Heist - Demo Deck": ["mercdemodeck"],
  "Embracing Power - Demo Deck": ["arasakademodeck"],
  "Night City Brawl S1 Participation Pack": ["nightcitybrawls1"],
  "Edgerunner Open S1 Braindance Pack": ["edgerunneropens1"],
};

/** Suffixe des extensions imprimées en français. */
const FRENCH_SUFFIX = "-fr";

/**
 * Cartes que peut contenir un produit scellé, dans l'ordre de ses extensions puis par numéro. Produit en
 * français : version française d'une extension quand elle existe. Liste vide : produit inconnu ou sans carte
 * au catalogue.
 */
export function productContentPrintings(productName: string, productLanguage: string, printings: readonly PrintingDTO[]) {
  const sets = CONTENT_SETS[productName];
  if (!sets) return [];
  const available = new Set(printings.map((printing) => printing.setCode));
  const codes = sets.map((code) =>
    productLanguage === "fr" && available.has(`${code}${FRENCH_SUFFIX}`) ? `${code}${FRENCH_SUFFIX}` : code,
  );
  const order = new Map(codes.map((code, index) => [code, index]));
  return printings
    .filter((printing) => order.has(printing.setCode))
    .sort(
      (left, right) =>
        (order.get(left.setCode) ?? 0) - (order.get(right.setCode) ?? 0) ||
        collectorOrder.compare(left.collectorNumber, right.collectorNumber),
    );
}

const collectorOrder = new Intl.Collator("en", { numeric: true });

/** Cartes que peut contenir le produit `productPrintingId` du catalogue (vide : inconnues). */
export function productContents(catalog: CatalogDTO, productPrintingId: string) {
  const product = catalog.printings.find((printing) => printing.id === productPrintingId);
  const card = product && catalog.cards.find((entry) => entry.id === product.cardId);
  return product && card ? productContentPrintings(card.canonicalName, product.language, catalog.printings) : [];
}

/**
 * Catalogue réduit aux cartes du produit, pour l'explorateur de la page d'ouverture ; produit aux cartes
 * inconnues : toutes les cartes (produits scellés exclus).
 */
export function openingCatalog(catalog: CatalogDTO, productPrintingId: string): CatalogDTO {
  const contents = productContents(catalog, productPrintingId);
  const printings = contents.length > 0 ? contents : catalog.printings.filter((printing) => !isSealedSetCode(printing.setCode));
  const codes = new Set(printings.map((printing) => printing.setCode));
  return { ...catalog, printings, sets: catalog.sets.filter((set) => codes.has(set.code)) };
}
