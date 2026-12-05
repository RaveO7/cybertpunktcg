import { useTranslations } from "next-intl";
import { LANGUAGES, isLocale } from "@/i18n/config";
import { withPlayLanguage, type PlayLanguages } from "@/lib/deck-play";

/** Réglage de la paire de langues du mode Play : choisir d'un côté la langue de l'autre les échange. */
export function PlayLanguagePanel({ pair, onChange }: { pair: PlayLanguages; onChange: (pair: PlayLanguages) => void }) {
  const t = useTranslations("decks.play");
  const sides = [
    { side: 0, label: t("firstLanguage") },
    { side: 1, label: t("secondLanguage") },
  ] as const;
  return (
    <fieldset className="flex flex-wrap items-end gap-3 border-b border-line bg-panel px-4 py-3 sm:px-6">
      <legend className="sr-only">{t("languages")}</legend>
      {sides.map(({ side, label }) => (
        <label key={side} className="flex min-w-36 flex-1 flex-col gap-1 text-xs text-muted sm:flex-none">
          {label}
          <select
            className="h-10 border border-line bg-background px-2 text-sm text-foreground"
            value={pair[side]}
            onChange={(event) => {
              if (isLocale(event.target.value)) onChange(withPlayLanguage(pair, side, event.target.value));
            }}
          >
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
        </label>
      ))}
    </fieldset>
  );
}
