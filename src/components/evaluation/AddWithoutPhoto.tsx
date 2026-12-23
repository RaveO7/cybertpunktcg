import { useState } from "react";
import { useTranslations } from "next-intl";
import type { CardDTO, CatalogDTO, PrintingDTO } from "@/lib/types";
import { PrintingSearch } from "./PrintingSearch";
import { SetForm } from "./SetForm";

/** Ajout de cartes sans photo : une extension entière (moins quelques numéros), ou une carte à la fois. */
export function AddWithoutPhoto({
  catalog,
  cardsById,
  ownedIds,
  language,
  onAddSet,
  onAddCard,
}: {
  catalog: CatalogDTO;
  cardsById: ReadonlyMap<string, CardDTO>;
  ownedIds: ReadonlySet<string>;
  /** Langue probable du lot : ses tirages passent d'abord. */
  language: string;
  onAddSet: (included: PrintingDTO[], excluded: PrintingDTO[]) => void;
  onAddCard: (printingId: string) => void;
}) {
  const t = useTranslations("evaluation");
  const [open, setOpen] = useState<"set" | "card" | null>(null);
  /** Change à chaque carte ajoutée : la recherche repart à vide pour la suivante. */
  const [searchNumber, setSearchNumber] = useState(0);
  const panels = [
    ["set", t("addSet")],
    ["card", t("addOne")],
  ] as const;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        {panels.map(([panel, label]) => (
          <button
            key={panel}
            type="button"
            aria-expanded={open === panel}
            onClick={() => setOpen(open === panel ? null : panel)}
            className={`h-12 border text-sm font-semibold ${open === panel ? "border-cyan bg-cyan/10 text-cyan" : "border-line hover:border-cyan hover:text-cyan"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {/* Gardé une fois replié : un numéro oublié se corrige sans tout ressaisir. */}
      <div hidden={open !== "set"} className="border border-line bg-panel p-4">
        <SetForm
          catalog={catalog}
          cardsById={cardsById}
          ownedIds={ownedIds}
          language={language}
          onAdd={(included, excluded) => {
            onAddSet(included, excluded);
            setOpen(null);
          }}
        />
      </div>
      {open === "card" ? (
        <div className="border border-line bg-panel p-4">
          <PrintingSearch
            key={searchNumber}
            printings={catalog.printings}
            cardsById={cardsById}
            language={language}
            initialQuery=""
            onPick={(printingId) => {
              onAddCard(printingId);
              setSearchNumber((current) => current + 1);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
