"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { usePreferences } from "@/components/PreferencesProvider";
import { useDisplayCurrency } from "@/components/pricing/use-display-currency";
import { chooseLocale } from "@/i18n/choose-locale";
import { LANGUAGES, type Locale } from "@/i18n/config";
import { CURRENCIES } from "@/lib/parse";
import type { CurrencyChoice } from "@/lib/pricing/currency";
import { SettingsField } from "./SettingsField";

/** Langue du site, thème et monnaie. */
export function DisplaySection() {
  const t = useTranslations();
  const locale = useLocale();
  const { prefs, setPrefs } = usePreferences();
  const { autoCurrency, choice, setChoice } = useDisplayCurrency();
  const [currencyError, setCurrencyError] = useState<string | null>(null);

  function changeCurrency(next: CurrencyChoice) {
    setCurrencyError(null);
    setChoice(next).catch((error: unknown) => setCurrencyError(error instanceof Error ? error.message : String(error)));
  }

  return (
    <div className="space-y-8">
      <SettingsField
        label={t("settings.language")}
        hint={t("settings.languageHint")}
        value={locale}
        onChange={(value) => chooseLocale(value as Locale)}
        options={LANGUAGES.map(({ code, label }) => ({ value: code, label }))}
      />
      <fieldset>
        <legend className="text-xs uppercase tracking-[0.14em] text-muted">{t("settings.theme")}</legend>
        <p className="mt-1 text-xs text-muted">{t("settings.themeHint")}</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(
            [
              { value: "dark", label: t("settings.themeDark") },
              { value: "light", label: t("settings.themeLight") },
            ] as const
          ).map((option) => {
            const active = prefs.theme === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setPrefs({ theme: option.value })}
                aria-pressed={active}
                className={`h-12 border text-sm ${
                  active ? "border-cyan bg-cyan/10 text-cyan" : "border-line text-muted hover:border-cyan hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div>
        <SettingsField
          label={t("settings.displayCurrency")}
          hint={t("settings.displayCurrencyHint")}
          value={choice}
          onChange={(value) => changeCurrency(value as CurrencyChoice)}
          options={[
            { value: "auto", label: t("settings.currencyAuto", { currency: autoCurrency }) },
            ...CURRENCIES.map((code) => ({ value: code, label: code })),
          ]}
        />
        {currencyError ? (
          <p role="alert" className="mt-2 text-xs text-danger">
            {currencyError}
          </p>
        ) : null}
      </div>
    </div>
  );
}
