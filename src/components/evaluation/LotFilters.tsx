import { useTranslations } from "next-intl";
import { SortControl } from "@/components/cards-explorer/SortControl";
import { lotSort, type LotView } from "./lot-view";

/** Recherche, tri et filtre de la liste ; le prix total reste celui du lot entier. */
export function LotFilters({ view, canHideOwned, onChange }: { view: LotView; canHideOwned: boolean; onChange: (view: LotView) => void }) {
  const t = useTranslations("evaluation");
  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        autoComplete="off"
        aria-label={t("searchLot")}
        placeholder={t("searchPlaceholder")}
        value={view.query}
        onChange={(event) => onChange({ ...view, query: event.target.value })}
        className="h-11 w-full border border-line-field bg-panel-2 px-3 text-base outline-none focus:border-cyan"
      />
      <SortControl sort={view.sort} onChange={(sort) => onChange({ ...view, sort: lotSort(view.sort, sort) })} />
      {canHideOwned ? (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={view.onlyNotOwned}
            onChange={(event) => onChange({ ...view, onlyNotOwned: event.target.checked })}
            className="size-5 accent-cyan"
          />
          {t("onlyNotOwned")}
        </label>
      ) : null}
    </div>
  );
}
