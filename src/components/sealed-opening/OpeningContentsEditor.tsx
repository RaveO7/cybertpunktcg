"use client";

import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { conditionTone, iconBtnClass } from "@/components/card-modal/shared";
import { OpeningCardGrid } from "@/components/sealed-opening/OpeningCardGrid";
import type { OpeningContents } from "@/components/sealed-opening/use-sealed-openings";
import { printingTitle } from "@/lib/cards/printings";
import { printingSearchEntry, rankBySearch, searchScore } from "@/lib/cards/search";
import { conditionOptionLabel } from "@/lib/condition-label";
import { isSealedSetCode } from "@/lib/reference-data";
import type { CatalogDTO, PrintingDTO } from "@/lib/types";

/** Résultats de recherche affichés : assez pour trouver une carte, légers sur téléphone. */
const MAX_RESULTS = 30;

/**
 * Cartes obtenues, avec la quantité et l'état de chacune : grille des cartes du produit quand on les connaît,
 * sinon recherche dans tout le catalogue chargé (cartes seulement).
 */
export function OpeningContentsEditor({
  catalog,
  productPrintings,
  contents,
  onChange,
}: {
  catalog: CatalogDTO;
  /** Cartes que contient le produit (vide : inconnues). */
  productPrintings: PrintingDTO[];
  contents: OpeningContents;
  onChange: (contents: OpeningContents) => void;
}) {
  const t = useTranslations();
  const searchId = useId();
  const [query, setQuery] = useState("");
  const cardsById = useMemo(() => new Map(catalog.cards.map((card) => [card.id, card])), [catalog.cards]);
  const printingsById = useMemo(() => new Map(catalog.printings.map((printing) => [printing.id, printing])), [catalog.printings]);
  // Recherche locale : le catalogue est déjà en mémoire, aucune requête.
  const results = useMemo(() => {
    if (query.trim().length < 2) return [];
    const matching = catalog.printings.filter((printing) => {
      if (isSealedSetCode(printing.setCode)) return false;
      const card = cardsById.get(printing.cardId);
      return card != null && searchScore(printingSearchEntry(card, printing), query) !== null;
    });
    return rankBySearch(matching, query, (printing) => {
      const card = cardsById.get(printing.cardId);
      return card ? printingSearchEntry(card, printing) : null;
    }).slice(0, MAX_RESULTS);
  }, [cardsById, catalog.printings, query]);

  const titleOf = (printing: PrintingDTO) => printingTitle(cardsById.get(printing.cardId), printing);
  const detailOf = (printing: PrintingDTO) =>
    [printing.setName, `#${printing.collectorNumber}`, printing.language.toUpperCase()].join(" · ");

  function add(printingId: string) {
    const existing = contents.find((line) => line.printingId === printingId && line.conditionCode === "NM");
    onChange(
      existing
        ? contents.map((line) => (line === existing ? { ...line, quantity: Math.min(999, line.quantity + 1) } : line))
        : [...contents, { printingId, conditionCode: "NM", quantity: 1 }],
    );
  }

  /** Un exemplaire de moins : sur la dernière ligne notée de cette carte. */
  function remove(printingId: string) {
    const index = contents.findLastIndex((line) => line.printingId === printingId);
    if (index !== -1) update(index, { quantity: contents[index].quantity - 1 });
  }

  const quantities = new Map<string, number>();
  for (const line of contents) quantities.set(line.printingId, (quantities.get(line.printingId) ?? 0) + line.quantity);

  function update(index: number, change: Partial<OpeningContents[number]>) {
    const next = contents.map((line, position) => (position === index ? { ...line, ...change } : line));
    onChange(next.filter((line) => line.quantity > 0));
  }

  return (
    <div className="flex flex-col gap-3">
      {productPrintings.length > 0 ? (
        <OpeningCardGrid printings={productPrintings} cardsById={cardsById} quantities={quantities} onAdd={add} onRemove={remove} />
      ) : (
        <div>
          <label htmlFor={searchId} className="mb-1.5 block text-sm font-semibold">
            {t("sealed.searchLabel")}
          </label>
          <input
            id={searchId}
            type="search"
            autoComplete="off"
            placeholder={t("sealed.searchPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-11 w-full border border-line-field bg-panel-2 px-3 text-base outline-none focus:border-cyan"
          />
          {query.trim().length >= 2 ? (
            results.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{t("sealed.noResult")}</p>
            ) : (
              <ul className="scrollbar-hud mt-2 max-h-56 overflow-y-auto border border-line">
                {results.map((printing) => (
                  <li key={printing.id} className="border-t border-line/50 first:border-t-0">
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-panel-2 focus-visible:bg-panel-2 focus-visible:outline-none"
                      onClick={() => add(printing.id)}
                      aria-label={t("sealed.addCard", { name: titleOf(printing) })}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{titleOf(printing)}</span>
                        <span className="block truncate font-mono text-xs text-muted">{detailOf(printing)}</span>
                      </span>
                      <span className="shrink-0 font-mono text-cyan" aria-hidden="true">
                        +
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </div>
      )}

      {contents.length === 0 ? (
        <p className="text-sm text-muted">{t("sealed.emptyContents")}</p>
      ) : (
        <ul className="flex flex-col border border-line">
          {contents.map((line, index) => {
            const printing = printingsById.get(line.printingId);
            const title = printing ? titleOf(printing) : line.printingId;
            return (
              <li key={`${line.printingId}:${line.conditionCode}`} className="flex flex-wrap items-center gap-2 border-t border-line/50 px-3 py-2 first:border-t-0">
                <span className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                  <span className="block truncate text-sm">{title}</span>
                  {printing ? <span className="block truncate font-mono text-xs text-muted">{detailOf(printing)}</span> : null}
                </span>
                <select
                  aria-label={t("modal.condition")}
                  value={line.conditionCode}
                  onChange={(event) => update(index, { conditionCode: event.target.value })}
                  className={`h-9 w-24 shrink-0 border border-line-field px-1 font-mono text-xs outline-none focus:border-cyan ${conditionTone(line.conditionCode)}`}
                >
                  {catalog.conditions.map((condition) => (
                    <option key={condition.code} value={condition.code}>
                      {conditionOptionLabel(condition, catalog.conditions)}
                    </option>
                  ))}
                </select>
                <span className="ml-auto inline-flex h-9 shrink-0 items-stretch border border-line-field sm:ml-0">
                  <button type="button" className={iconBtnClass} aria-label={t("modal.decreaseQty")} onClick={() => update(index, { quantity: line.quantity - 1 })}>
                    −
                  </button>
                  <span className="grid w-8 place-items-center font-mono text-sm" aria-label={t("modal.quantity")}>
                    {line.quantity}
                  </span>
                  <button
                    type="button"
                    className={iconBtnClass}
                    aria-label={t("modal.increaseQty")}
                    onClick={() => update(index, { quantity: Math.min(999, line.quantity + 1) })}
                  >
                    +
                  </button>
                </span>
                <button
                  type="button"
                  className="grid h-9 w-9 shrink-0 place-items-center text-muted hover:text-danger focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-danger"
                  aria-label={t("sealed.removeCard", { name: title })}
                  onClick={() => update(index, { quantity: 0 })}
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
