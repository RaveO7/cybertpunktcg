// Monnaie d'affichage des prix : choix manuel (compte, puis navigateur), sinon pays de connexion.
// Partagé client/serveur : pas de Zod ici.
import type { CurrencyCode } from "@/lib/parse";

/** Choix de monnaie enregistré : « auto » = selon le pays. */
export type CurrencyChoice = "auto" | CurrencyCode;

// Pays européens dont le marché de référence est Cardmarket (prix en €). Le Royaume-Uni a sa monnaie.
const EURO_MARKET_COUNTRIES = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT",
  "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "IS", "LI", "NO", "CH", "AD", "MC", "SM", "VA", "ME", "AL", "BA", "MK", "RS", "XK", "MD", "UA", "GI",
]);

/** Monnaie d'un pays (code ISO alpha-2) : € en Europe, £ au Royaume-Uni, $ ailleurs, € si inconnu. */
export function currencyForCountry(country: string | null | undefined): CurrencyCode {
  if (!country) return "EUR";
  if (country === "GB") return "GBP";
  return EURO_MARKET_COUNTRIES.has(country) ? "EUR" : "USD";
}

/** Le choix du compte passe avant celui du navigateur, qui passe avant le pays. */
export function resolveDisplayCurrency(input: {
  accountChoice: CurrencyCode | null | undefined;
  storedChoice: CurrencyChoice;
  country: string | null | undefined;
}): CurrencyCode {
  if (input.accountChoice) return input.accountChoice;
  if (input.storedChoice !== "auto") return input.storedChoice;
  return currencyForCountry(input.country);
}
