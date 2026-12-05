"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { CardImage } from "@/components/CardImage";
import { useCollection } from "@/components/CollectionProvider";
import { OverlaySkeleton } from "@/components/site/ScreenSkeleton";
import { requestCatalog } from "@/lib/boot-requests";
import { siblingPrintings } from "@/lib/cards/printings";
import type { DeckCardLine } from "@/lib/meta-decks/read";
import type { CatalogDTO } from "@/lib/types";

// Fiche carte habituelle (catalogue, collection), chargée au premier clic.
const CardModal = dynamic(() => import("@/components/CardModal").then((module) => module.CardModal), { loading: () => <OverlaySkeleton /> });

/** Section de la page d'un deck : un type de carte (libellés traduits côté serveur, le bloc catalog n'est pas envoyé au navigateur). */
export type DeckCardGroup = { key: string; label: string; lines: DeckCardLine[] };

/** Cartes d'un deck en grandes images, par type ; un clic ouvre la fiche carte habituelle. */
export function DeckCardGallery({ groups }: { groups: DeckCardGroup[] }) {
  const t = useTranslations("errors");
  const collection = useCollection();
  // Visiteur : CollectionProvider ne charge pas le catalogue ; il est demandé au premier clic.
  const [ownCatalog, setOwnCatalog] = useState<CatalogDTO | null>(null);
  const [loadError, setLoadError] = useState(false);
  const catalog = collection.catalog ?? ownCatalog;
  const [selected, setSelected] = useState<string | null>(null);
  // Ordre de navigation de la fiche (flèches) : celui de l'affichage.
  const ordered = groups.flatMap((group) => group.lines);

  /** Tirage ouvert pour une carte du deck : celui de l'image affichée, sinon le premier. */
  function printingOf(source: CatalogDTO, line: DeckCardLine) {
    const printings = source.printings.filter((printing) => printing.cardId === line.cardId);
    return (printings.find((printing) => printing.imagePath === line.imagePath) ?? printings[0])?.id ?? null;
  }

  async function open(line: DeckCardLine) {
    setLoadError(false);
    let source = catalog;
    if (!source) {
      source = await requestCatalog().catch(() => null);
      if (!source) {
        setLoadError(true);
        return;
      }
      setOwnCatalog(source);
    }
    setSelected(printingOf(source, line));
  }

  const printing = catalog && selected ? catalog.printings.find((entry) => entry.id === selected) : undefined;
  const card = printing && catalog?.cards.find((entry) => entry.id === printing.cardId);
  const position = card ? ordered.findIndex((line) => line.cardId === card.id) : -1;
  const neighbor = (offset: number) => {
    const line = ordered[position + offset];
    return catalog && line && position >= 0 ? printingOf(catalog, line) : null;
  };
  const signedIn = Boolean(collection.user);

  return (
    <div className="flex flex-col gap-8">
      {groups.map((group) => (
        <section key={group.key} aria-labelledby={`deck-${group.key}`}>
          <h2 id={`deck-${group.key}`} className="mb-3 flex items-baseline gap-2 border-b border-line pb-2 text-lg text-cyan">
            {group.label}
            <span className="font-mono text-sm text-muted tabular-nums">{group.lines.reduce((sum, line) => sum + line.quantity, 0)}</span>
          </h2>
          <ul className={`grid gap-3 sm:gap-4 ${group.key === "Legend" ? "grid-cols-3 sm:max-w-2xl" : "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6"}`}>
            {group.lines.map((line) => (
              <li key={line.cardId}>
                <button
                  type="button"
                  className="group block w-full text-left focus-visible:outline-2 focus-visible:outline-cyan"
                  onClick={() => void open(line)}
                >
                  <span className="relative block transition duration-200 group-hover:-translate-y-1">
                    {line.imagePath ? (
                      <CardImage
                        src={line.imagePath}
                        alt=""
                        loading="lazy"
                        sizes="(min-width: 1024px) 170px, (min-width: 640px) 25vw, 33vw"
                        className="aspect-[63/88] w-full rounded-lg bg-black object-contain shadow-[0_8px_24px_rgba(0,0,0,0.5)] ring-1 ring-line transition group-hover:ring-2 group-hover:ring-cyan"
                      />
                    ) : (
                      <span className="grid aspect-[63/88] w-full place-items-center rounded-lg border border-dashed border-line p-1 text-center text-[11px] text-muted">
                        {line.name}
                      </span>
                    )}
                    {line.quantity > 1 ? (
                      <span className="absolute top-1.5 right-1.5 rounded-md border border-yellow/60 bg-black/85 px-1.5 py-0.5 font-mono text-xs font-bold text-yellow tabular-nums">
                        ×{line.quantity}
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1.5 block truncate text-[12px] text-foreground/85 group-hover:text-cyan">{line.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {loadError ? (
        <p role="alert" className="text-sm text-yellow">
          {t("body")}
        </p>
      ) : null}
      {printing && card && catalog ? (
        <CardModal
          printing={printing}
          card={card}
          siblings={siblingPrintings(catalog.printings, printing)}
          items={collection.items.filter((item) => item.printingId === printing.id)}
          conditions={catalog.conditions}
          ownedIds={new Set(collection.items.filter((item) => item.quantity > 0).map((item) => item.printingId))}
          onOpen={setSelected}
          onClose={() => setSelected(null)}
          prevId={neighbor(-1)}
          nextId={neighbor(1)}
          readOnly={!signedIn}
          onSave={signedIn ? (input) => collection.saveLine({ ...input, printingId: printing.id, mode: "add" }) : undefined}
          onPatch={signedIn ? collection.patchLine : undefined}
          onDelete={signedIn ? collection.deleteLine : undefined}
          pendingIds={signedIn ? collection.pendingIds : undefined}
        />
      ) : null}
    </div>
  );
}
