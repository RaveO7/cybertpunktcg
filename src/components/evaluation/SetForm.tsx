import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Chips } from "@/components/filter-panel/Chips";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import { matchNumberList } from "@/lib/cards/number-list";
import { printingsPriceTotal } from "@/lib/cards/pricing";
import { printingTitle } from "@/lib/cards/printings";
import { marketAmount, rank } from "@/lib/cards/sort";
import { FRENCH_SOURCE_SET_CODE, MAIN_SET_CODE, partitionCatalogSets, RARITY_ORDER } from "@/lib/reference-data";
import type { CardDTO, CatalogDTO, PrintingDTO } from "@/lib/types";

/** Extension entière, ou certaines raretés, « toutes sauf » ou « seulement » les numéros donnés par le vendeur. */
export function SetForm({
  catalog,
  cardsById,
  ownedIds,
  language,
  onAdd,
}: {
  catalog: CatalogDTO;
  cardsById: ReadonlyMap<string, CardDTO>;
  ownedIds: ReadonlySet<string>;
  language: string;
  onAdd: (included: PrintingDTO[], excluded: PrintingDTO[]) => void;
}) {
  const t = useTranslations("evaluation");
  const fmt = useDisplayFormat();
  const id = useId();
  const [chosenSet, setChosenSet] = useState<string | null>(null);
  const [rarities, setRarities] = useState<string[]>([]);
  const [mode, setMode] = useState<"allExcept" | "only">("allExcept");
  const [numbers, setNumbers] = useState("");

  const setCode = chosenSet ?? (language === "fr" ? FRENCH_SOURCE_SET_CODE : MAIN_SET_CODE);
  const { cardSets } = partitionCatalogSets(catalog.sets);
  const inSet = useMemo(() => catalog.printings.filter((printing) => printing.setCode === setCode), [catalog, setCode]);
  const listed = useMemo(() => matchNumberList(numbers, inSet), [numbers, inSet]);
  const rarityOptions = [...new Set(inSet.flatMap(({ rarity }) => rarity ?? []))].sort((a, b) => rank(RARITY_ORDER, a) - rank(RARITY_ORDER, b));

  const category = inSet.filter(({ rarity }) => rarities.length === 0 || (rarity !== null && rarities.includes(rarity)));
  const included = category.filter((printing) => listed.ids.has(printing.id) === (mode === "only"));
  const excluded = mode === "allExcept" ? category.filter((printing) => listed.ids.has(printing.id)) : [];
  const price = (printings: PrintingDTO[]) => fmt.money(printingsPriceTotal(printings).total);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onAdd(included, excluded);
      }}
    >
      <div>
        <label htmlFor={`${id}-set`} className="mb-1.5 block text-sm font-semibold">
          {t("set")}
        </label>
        <select
          id={`${id}-set`}
          value={setCode}
          onChange={(event) => {
            setChosenSet(event.target.value);
            setRarities([]);
          }}
          className="h-11 w-full border border-line-field bg-panel-2 px-3 text-base"
        >
          {cardSets.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <Chips label={t("rarities")} options={rarityOptions} selected={rarities} onChange={setRarities} />
      <div>
        <div className="mb-3 grid grid-cols-2">
          {(["allExcept", "only"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={`h-11 border text-sm ${mode === value ? "border-yellow bg-yellow/10 text-yellow" : "border-line text-muted"}`}
            >
              {t(value)}
            </button>
          ))}
        </div>
        <label htmlFor={`${id}-numbers`} className="mb-1.5 block text-sm font-semibold">
          {t("numbers")}
        </label>
        <textarea
          id={`${id}-numbers`}
          rows={2}
          value={numbers}
          onChange={(event) => setNumbers(event.target.value)}
          aria-describedby={`${id}-hint`}
          className="w-full border border-line-field bg-panel-2 px-3 py-2 text-base outline-none focus:border-cyan"
        />
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {t("numbersHint")}
        </p>
      </div>
      {listed.unknown.length > 0 ? (
        <p role="status" className="text-sm text-danger">
          {t("unknownNumbers", { list: listed.unknown.join(", ") })}
        </p>
      ) : null}
      {excluded.length > 0 ? (
        <div className="text-sm">
          <p className="font-semibold">{t("excluded", { n: excluded.length, price: price(excluded) })}</p>
          <ul className="mt-1 max-h-60 overflow-y-auto">
            {excluded.map((printing) => {
              const market = marketAmount(printing);
              return (
                <li key={printing.id} className="flex gap-2 border-t border-line/50 py-1.5 first:border-t-0">
                  <span className="shrink-0 font-mono text-muted">#{printing.collectorNumber}</span>
                  <span className="min-w-0 flex-1">
                    {printingTitle(cardsById.get(printing.cardId), printing)}
                    {ownedIds.has(printing.id) ? null : <span className="block text-xs text-cyan">{t("notOwnedBadge")}</span>}
                  </span>
                  <span className="shrink-0 font-mono tabular-nums">{market != null && market > 0 ? fmt.money(market) : t("noPrice")}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <button
        type="submit"
        disabled={included.length === 0}
        className="min-h-12 bg-yellow px-3 text-sm font-semibold text-black hover:brightness-110 disabled:opacity-60"
      >
        {t("addToLot", { n: included.length, price: price(included) })}
      </button>
      <p className="text-xs text-muted">{t("onceOnly")}</p>
    </form>
  );
}
