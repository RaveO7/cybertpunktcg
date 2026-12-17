"use client";

import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { CardTile } from "@/components/CardTile";
import { useCollection } from "@/components/CollectionProvider";
import { aggregateCollection, ownershipOf } from "@/lib/cards/collection-stats";
import { printingSearchEntry, rankBySearch, searchScore } from "@/lib/cards/search";
import type { CardDTO, PrintingDTO } from "@/lib/types";

/** Largeur des images : 2 colonnes sur téléphone, 3 puis 4 sur les écrans plus larges (fenêtre de 64rem au plus). */
const IMAGE_SIZES = "(min-width: 1024px) 240px, (min-width: 640px) 32vw, 48vw";

/**
 * Cartes que contient le produit, en grille comme la page Cartes en mode ajout : toucher une carte en
 * note un exemplaire de plus, son badge − / + corrige le nombre. Un champ filtre la grille.
 */
export function OpeningCardGrid({
  printings,
  cardsById,
  quantities,
  onAdd,
  onRemove,
}: {
  /** Cartes du produit, dans l'ordre d'affichage. */
  printings: PrintingDTO[];
  cardsById: Map<string, CardDTO>;
  /** Exemplaires notés par impression. */
  quantities: Map<string, number>;
  onAdd: (printingId: string) => void;
  onRemove: (printingId: string) => void;
}) {
  const t = useTranslations("sealed");
  const filterId = useId();
  const [query, setQuery] = useState("");
  const { items } = useCollection();
  const owned = useMemo(() => aggregateCollection(items), [items]);

  const shown = useMemo(() => {
    if (query.trim().length === 0) return printings;
    const entry = (printing: PrintingDTO) => {
      const card = cardsById.get(printing.cardId);
      return card ? printingSearchEntry(card, printing) : null;
    };
    const matching = printings.filter((printing) => {
      const search = entry(printing);
      return search !== null && searchScore(search, query) !== null;
    });
    return rankBySearch(matching, query, entry);
  }, [cardsById, printings, query]);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <label htmlFor={filterId} className="mb-1.5 block text-sm font-semibold">
          {t("filterLabel", { count: printings.length })}
        </label>
        <input
          id={filterId}
          type="search"
          autoComplete="off"
          placeholder={t("searchPlaceholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-11 w-full border border-line-field bg-panel-2 px-3 text-base outline-none focus:border-cyan"
        />
        <p className="mt-1.5 text-xs text-muted">{t("gridHint")}</p>
      </div>

      {shown.length === 0 ? (
        <p className="text-sm text-muted">{t("noResult")}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((printing) => (
            <li key={printing.id}>
              <CardTile
                printing={printing}
                card={cardsById.get(printing.cardId)}
                ownedQty={ownershipOf(printing.id, owned).qty}
                queued={quantities.get(printing.id) ?? 0}
                active={false}
                addMode
                onClick={() => onAdd(printing.id)}
                // Pas de menu propre à la carte ici : celui du navigateur reste.
                onContextMenu={() => undefined}
                onQueue={() => onAdd(printing.id)}
                onUnqueue={() => onRemove(printing.id)}
                imageSizes={IMAGE_SIZES}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
