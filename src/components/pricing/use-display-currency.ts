"use client";

import { useMemo } from "react";
import { useCollection } from "@/components/CollectionProvider";
import { usePreferences } from "@/components/PreferencesProvider";
import { useNumberFormat, type NumberFormat } from "@/i18n/number-format";
import type { CurrencyCode } from "@/lib/parse";
import type { CurrencyChoice } from "@/lib/pricing/currency";
import { useResolvedCurrency } from "./use-resolved-currency";

/**
 * Monnaie d'affichage des prix. `choice` est le réglage affiché, `autoCurrency` la monnaie du pays ;
 * `setChoice` l'enregistre dans le navigateur et, connecté, sur le compte.
 */
export function useDisplayCurrency() {
  const { setPrefs } = usePreferences();
  const { user, setAccountCurrency } = useCollection();
  const resolved = useResolvedCurrency(user);

  async function setChoice(next: CurrencyChoice) {
    setPrefs({ displayCurrency: next });
    if (user) await setAccountCurrency(next);
  }

  return { ...resolved, setChoice };
}

/** Formats de la page dont `money` vaut par défaut la monnaie d'affichage (prix du catalogue converti). */
export function useDisplayFormat(): NumberFormat & { currency: CurrencyCode } {
  const fmt = useNumberFormat();
  const { currency } = useDisplayCurrency();
  return useMemo(() => ({ ...fmt, currency, money: (amount, code = currency) => fmt.money(amount, code) }), [fmt, currency]);
}
