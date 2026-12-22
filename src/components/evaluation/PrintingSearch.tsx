import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { printingTitle } from "@/lib/cards/printings";
import { MIN_SEARCH_LENGTH, searchPrintings } from "@/lib/cards/search";
import type { CardDTO, PrintingDTO } from "@/lib/types";
import { printingLabel } from "./printing-label";

/** Résultats affichés : assez pour trouver une carte, légers sur téléphone. */
const MAX_RESULTS = 30;

/** Recherche de la bonne carte ; les tirages dans la langue du lot passent d'abord. */
export function PrintingSearch({
  printings,
  cardsById,
  language,
  initialQuery,
  onPick,
}: {
  printings: PrintingDTO[];
  cardsById: ReadonlyMap<string, CardDTO>;
  language: string | undefined;
  /** Nom de la carte à corriger : ses autres versions sont proposées aussitôt. */
  initialQuery: string;
  onPick: (printingId: string) => void;
}) {
  const t = useTranslations("evaluation");
  const id = useId();
  const [query, setQuery] = useState(initialQuery);
  const results = useMemo(() => {
    const found = searchPrintings(printings, cardsById, query);
    const inLanguage = found.filter((printing) => printing.language === language);
    return [...inLanguage, ...found.filter((printing) => printing.language !== language)].slice(0, MAX_RESULTS);
  }, [printings, cardsById, language, query]);

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {t("searchLabel")}
      </label>
      <input
        id={id}
        type="search"
        autoComplete="off"
        placeholder={t("searchPlaceholder")}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="h-11 w-full border border-line-field bg-panel-2 px-3 text-base outline-none focus:border-cyan"
      />
      {query.trim().length >= MIN_SEARCH_LENGTH && results.length === 0 ? <p className="mt-2 text-sm text-muted">{t("noResult")}</p> : null}
      <ul className="mt-2 flex flex-col">
        {results.map((printing) => {
          const name = printingTitle(cardsById.get(printing.cardId), printing);
          const detail = printingLabel(printing);
          return (
            <li key={printing.id} className="border-t border-line/50 first:border-t-0">
              <button
                type="button"
                onClick={() => onPick(printing.id)}
                aria-label={t("pick", { name, detail })}
                className="flex w-full items-center gap-3 py-2 text-left hover:bg-panel-2"
              >
                {printing.imagePath ? <CardImage src={printing.imagePath} alt="" className="h-20 w-14 shrink-0 bg-black object-contain" loading="lazy" /> : null}
                <span className="min-w-0 flex-1">
                  <span className="block text-sm">{name}</span>
                  <span className="block font-mono text-xs text-muted">{detail}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
