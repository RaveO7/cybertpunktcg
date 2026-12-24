import type { ExchangeRateDTO } from "./pricing/convert";
import type { SORT_KEYS } from "./reference-data";

export type { AuthUser, CollectionItemDTO, DeckDTO, SealedOpeningDTO, WishlistItemDTO } from "./api-responses";

export type CardDTO = {
  id: string;
  externalId: string;
  slug: string;
  name: string;
  subname: string | null;
  canonicalName: string;
  rulesText: string | null;
  flavorText: string | null;
  color: string | null;
  cardType: string | null;
  isEddiable: boolean | null;
  cost: number | null;
  power: number | null;
  ram: number | null;
  /** « legal », « not-legal » ou null (produits scellés). */
  legality?: string | null;
  tags: string[];
  keywords: string[];
};

export type PrintingDTO = {
  id: string;
  cardId: string;
  externalId: string;
  setCode: string;
  setName: string;
  collectorNumber: string;
  rarity: string | null;
  language: string;
  localizedName: string | null;
  imagePath: string | null;
  artist: string | null;
  printedRulesText: string | null;
  officialFinish: string | null;
  /** Produit Cardmarket relié par l'import des prix (liens d'achat), null si jamais coté. */
  cardmarketProductId: number | null;
  /** Prix tendance Cardmarket, en €. */
  marketPrice: string | null;
  previousMarketPrice: string | null;
  /** Prix de marché TCGplayer, en $. */
  tcgplayerPrice: string | null;
  previousTcgplayerPrice: string | null;
  /** Produit TCGplayer (lien direct vers sa fiche). */
  tcgplayerProductId: number | null;
  /** Annonce CardNexus la moins chère dans la langue de l'impression, en €, et son jour (absent sans annonce). */
  cardnexusPrice?: { amount: string; day: string };
  /**
   * Posés côté client par `toDisplayCatalog`, qui exprime alors `marketPrice`, `previousMarketPrice` et
   * `priceGuide` dans la monnaie d'affichage : prix venu d'une autre source convertie, et prix Cardmarket
   * d'origine en € (liste de souhaits, dont les alertes restent en €).
   */
  priceConverted?: boolean;
  /** Source du prix affiché (`marketPrice`), null sans prix. */
  priceSource?: "cardmarket" | "tcgplayer" | null;
  cardmarketPrice?: string | null;
  previousCardmarketPrice?: string | null;
  /** Autres prix du guide Cardmarket (absent si aucun n'est connu). */
  priceGuide?: PriceGuideDTO;
};

/** Prix du guide Cardmarket hors tendance : plus bas, moyenne de vente, moyennes 7 et 30 jours. */
export type PriceGuideDTO = {
  low?: string;
  avg?: string;
  avg7?: string;
  avg30?: string;
};

export type SetDTO = {
  code: string;
  name: string;
  number: number | null;
  releaseDate: string | null;
  logoUrl: string | null;
  description: string | null;
  cardCount: number;
  status: string;
  sortOrder: number;
};

export type ConditionDTO = {
  code: string;
  name: string;
  sortOrder: number;
};

export type CatalogDTO = {
  sets: SetDTO[];
  conditions: ConditionDTO[];
  cards: CardDTO[];
  printings: PrintingDTO[];
  hasPrices: boolean;
  /** Taux BCE depuis 2026 ; absent d'un catalogue enregistré hors ligne par une version précédente. */
  exchangeRates?: ExchangeRateDTO[];
};

export type CollectionFilter = "all" | "owned" | "missing" | "duplicates";

export type SortKey = (typeof SORT_KEYS)[number];

export type Filters = {
  q: string;
  language: string;
  set: string;
  colors: string[];
  types: string[];
  tags: string[];
  keywords: string[];
  costs: string[];
  powers: string[];
  rams: string[];
  artists: string[];
  eddiable: "" | "true" | "false";
  rarity: string;
  collection: CollectionFilter;
  condition: string;
  sort: SortKey;
  page: number;
  printingId: string | null;
};

export type Ownership = {
  qty: number;
  conditions: string[];
};

export type Progress = {
  uniqueOwned: number;
  total: number;
  missing: number;
  duplicates: number;
  extraCopies: number;
  totalCopies: number;
  percent: number;
};

export type Facets = {
  languages: string[];
  colors: string[];
  types: string[];
  tags: string[];
  keywords: string[];
  costs: string[];
  powers: string[];
  rams: string[];
  artists: string[];
  rarities: string[];
  eddiable: boolean;
};
