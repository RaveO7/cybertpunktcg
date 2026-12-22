/**
 * Schémas des réponses de /api dont le type reste écrit côté serveur (boutiques, historique, liste des
 * tournois) : chaque schéma doit décrire exactement ce type, ni plus strict ni plus lâche. Vérifié par
 * `npm run typecheck` (expectTypeOf) ; les tests de tests/db vérifient les réponses réelles des routes.
 */
import { describe, expectTypeOf, it } from "vitest";
import type * as z from "zod/mini";
import type {
  addressSuggestionSchema,
  adminMetaImportSchema,
  adminStatisticsSchema,
  clickMapSchema,
  adminShopSchema,
  citySuggestionsSchema,
  commandResultSchema,
  directoryFacetsSchema,
  directoryMapSchema,
  publicDirectorySchema,
  attachedTournamentsSchema,
  ownedShopSchema,
  placeSchema,
  portfolioOpeningSchema,
  portfolioPointSchema,
  portfolioPurchaseSchema,
  printingHistorySchema,
  referencePricesSchema,
  shopDetailSchema,
  shopSummarySchema,
  TournamentListItem,
  tournamentViewSchema,
} from "../../src/lib/api-responses";
import type { AdminStatistics } from "../../src/lib/admin-stats";
import type { clickMap } from "../../src/lib/admin-stats/click-map";
import type { jobStatusSummary } from "../../src/lib/job-status";
import type { MetaImportResult } from "../../src/lib/meta-decks/import";
import type { AddressSuggestion, CitySuggestion } from "../../src/lib/geo/geocode";
import type { Place } from "../../src/lib/geo/location";
import type { PortfolioOpening, PortfolioPurchase } from "../../src/lib/investment-history";
import type { loadReferencePrices } from "../../src/lib/investment/reference-prices";
import type { PortfolioHistoryPoint, buildPrintingHistory } from "../../src/lib/price-history";
import type { AdminShop, OwnedShop, ShopDetail, ShopSummary, listAttachedTournaments } from "../../src/lib/shops/shops";
import type { CommandResult } from "../../src/lib/tournament/command-context";
import type { listTournaments } from "../../src/lib/tournament/commands";
import type { DirectoryFacets, DirectoryMapResult, DirectoryResult } from "../../src/lib/tournament/directory";
import type { TournamentView } from "../../src/lib/tournament/view";

// Type aplati à tous les niveaux : la comparaison distingue `A & B` d'un objet aux mêmes champs.
type Flat<T> = T extends object ? { [K in keyof T]: Flat<T[K]> } : T;

describe("schémas des réponses = types du serveur", () => {
  it("boutiques", () => {
    expectTypeOf<z.infer<typeof placeSchema>>().toEqualTypeOf<Place>();
    expectTypeOf<z.infer<typeof shopSummarySchema>>().toEqualTypeOf<ShopSummary>();
    expectTypeOf<z.infer<typeof shopDetailSchema>>().toEqualTypeOf<Flat<ShopDetail>>();
    expectTypeOf<z.infer<typeof ownedShopSchema>>().toEqualTypeOf<Flat<OwnedShop>>();
    expectTypeOf<z.infer<typeof adminShopSchema>>().toEqualTypeOf<Flat<AdminShop>>();
    expectTypeOf<z.infer<typeof attachedTournamentsSchema>["tournaments"]>().toEqualTypeOf<Awaited<ReturnType<typeof listAttachedTournaments>>>();
  });

  it("import des decks méta (administration)", () => {
    expectTypeOf<z.infer<typeof adminMetaImportSchema>["result"]>().toEqualTypeOf<MetaImportResult>();
    expectTypeOf<z.infer<typeof adminMetaImportSchema>["job"]>().toEqualTypeOf<Awaited<ReturnType<typeof jobStatusSummary>>>();
  });

  it("statistiques (administration)", () => {
    expectTypeOf<z.infer<typeof adminStatisticsSchema>>().toEqualTypeOf<AdminStatistics>();
    expectTypeOf<z.infer<typeof clickMapSchema>>().toEqualTypeOf<Awaited<ReturnType<typeof clickMap>>>();
  });

  it("historique de la valeur", () => {
    expectTypeOf<z.infer<typeof portfolioPointSchema>>().toEqualTypeOf<PortfolioHistoryPoint>();
    expectTypeOf<z.infer<typeof portfolioPurchaseSchema>>().toEqualTypeOf<PortfolioPurchase>();
    expectTypeOf<z.infer<typeof portfolioOpeningSchema>>().toEqualTypeOf<PortfolioOpening>();
    expectTypeOf<z.infer<typeof printingHistorySchema>["points"]>().toEqualTypeOf<ReturnType<typeof buildPrintingHistory>>();
    expectTypeOf<z.infer<typeof referencePricesSchema>>().toEqualTypeOf<Awaited<ReturnType<typeof loadReferencePrices>>>();
  });

  it("liste des tournois du compte", () => {
    expectTypeOf<TournamentListItem>().toEqualTypeOf<Awaited<ReturnType<typeof listTournaments>>[number]>();
  });

  it("vue d'un tournoi (console, page du joueur)", () => {
    type View = z.infer<typeof tournamentViewSchema>;
    expectTypeOf<View>().toEqualTypeOf<Flat<TournamentView>>();
  });

  it("résultat d'une action d'organisateur", () => {
    expectTypeOf<z.infer<typeof commandResultSchema>>().toEqualTypeOf<Flat<CommandResult>>();
  });

  it("annuaire public et recherche de lieux", () => {
    expectTypeOf<z.infer<typeof publicDirectorySchema>>().toEqualTypeOf<Flat<DirectoryResult>>();
    expectTypeOf<z.infer<typeof directoryMapSchema>>().toEqualTypeOf<Flat<DirectoryMapResult>>();
    expectTypeOf<z.infer<typeof directoryFacetsSchema>>().toEqualTypeOf<DirectoryFacets>();
    expectTypeOf<z.infer<typeof citySuggestionsSchema>["cities"][number]>().toEqualTypeOf<CitySuggestion>();
    expectTypeOf<z.infer<typeof addressSuggestionSchema>>().toEqualTypeOf<Flat<AddressSuggestion>>();
  });
});
