"use client";

import { useSyncExternalStore } from "react";
import { usePreferences } from "@/components/PreferencesProvider";
import { COUNTRY_COOKIE, isCountryCode } from "@/lib/i18n/geo-locale";
import { currencyForCountry, resolveDisplayCurrency, type CurrencyChoice } from "@/lib/pricing/currency";
import type { AuthUser } from "@/lib/types";

// Le pays ne change pas pendant la visite : pas d'abonnement.
const subscribeNever = () => () => undefined;

function readCountryCookie() {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${COUNTRY_COOKIE}=([^;]+)`));
  return match && isCountryCode(match[1]) ? match[1] : null;
}

/** Pays de connexion (cookie posé par le proxy), null au rendu serveur ou s'il est inconnu. */
function useCountry() {
  return useSyncExternalStore(subscribeNever, readCountryCookie, () => null);
}

/** Monnaie d'affichage d'un utilisateur (ou d'un visiteur) : compte, puis navigateur, puis pays. */
export function useResolvedCurrency(user: AuthUser | null) {
  const { prefs } = usePreferences();
  const country = useCountry();
  const accountChoice = user?.currency ?? null;
  return {
    currency: resolveDisplayCurrency({ accountChoice, storedChoice: prefs.displayCurrency, country }),
    choice: (accountChoice ?? prefs.displayCurrency) satisfies CurrencyChoice,
    autoCurrency: currencyForCountry(country),
  };
}

