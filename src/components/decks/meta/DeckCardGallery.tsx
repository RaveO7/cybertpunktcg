"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { CardImage } from "@/components/CardImage";
import { useCollection } from "@/components/CollectionProvider";
import { CompleteDeckButton } from "@/components/decks/CompleteDeckButton";
import { OverlaySkeleton } from "@/components/site/ScreenSkeleton";
import { requestCatalog } from "@/lib/boot-requests";
import { cardLanguage, defaultChoice, pickPrinting } from "@/lib/cards/default-printing";
import { siblingPrintings } from "@/lib/cards/printings";
import { useCardTilt } from "@/lib/client/use-card-tilt";
import { ownedCopiesByCard } from "@/lib/deck-rules";
import type { DeckCardLine } from "@/lib/meta-decks/read";
import type { CatalogDTO, PrintingDTO } from "@/lib/types";

// Fiche carte habituelle (catalogue, collection), chargée au premier clic.
const CardModal = dynamic(() => import("@/components/CardModal").then((module) => module.CardModal), { loading: () => <OverlaySkeleton /> });

/**
 * Section de la page d'un deck : un type de carte, ou le sideboard (libellés traduits côté serveur, le bloc
 * catalog n'est pas envoyé au navigateur). `slots` : places de la section, les libres montrées vides.
 */
export type DeckCardGroup = { key: string; label: string; lines: DeckCardLine[]; slots?: number };

/** Clé de la section du sideboard : ses exemplaires possédés servent d'abord au deck principal. */
export const SIDEBOARD_GROUP = "sideboard";

/**
 * Recouvrement des exemplaires d'une pile : marge négative en % de la largeur (hauteur d'une carte
 * 88/63 ≈ 139,7 %), seule une bande de 12 % de chaque exemplaire du dessous reste visible.
 */
const STACK_OFFSET = "-127.7%";

/**
 * Cartes d'un deck en grandes images, par type, les exemplaires empilés ; connecté, les exemplaires
 * absents de la collection sont grisés. Un clic ouvre la fiche carte habituelle.
 */
export function DeckCardGallery({ groups, starterSet }: { groups: DeckCardGroup[]; starterSet?: string }) {
  const t = useTranslations("errors");
  const tDecks = useTranslations("decks");
  const locale = useLocale();
  const collection = useCollection();
  const { user, requireCatalog } = collection;
  useEffect(() => {
    if (user) requireCatalog();
  }, [user, requireCatalog]);
  // Exemplaires possédés par carte (tous tirages confondus) ; null pour un visiteur : rien n'est grisé.
  const owned = useMemo(
    () => (user && collection.catalog ? ownedCopiesByCard(collection.items, collection.catalog.printings) : null),
    [user, collection.catalog, collection.items],
  );
  // Exemplaires pris par le deck principal, déduits de ce qui reste pour le sideboard (cf. sideboardShortfall).
  const mainCopies = new Map<string, number>();
  for (const line of groups.filter((group) => group.key !== SIDEBOARD_GROUP).flatMap((group) => group.lines)) {
    mainCopies.set(line.cardId, (mainCopies.get(line.cardId) ?? 0) + line.quantity);
  }
  const ownedFor = (group: DeckCardGroup, cardId: string) =>
    Math.max(0, (owned?.get(cardId) ?? 0) - (group.key === SIDEBOARD_GROUP ? (mainCopies.get(cardId) ?? 0) : 0));
  // Visiteur : CollectionProvider ne charge pas le catalogue ; il est demandé au premier clic.
  const [ownCatalog, setOwnCatalog] = useState<CatalogDTO | null>(null);
  const [loadError, setLoadError] = useState(false);
  const catalog = collection.catalog ?? ownCatalog;
  const [selected, setSelected] = useState<string | null>(null);
  // Ordre de navigation de la fiche (flèches) : celui de l'affichage.
  const ordered = groups.flatMap((group) => group.lines);

  // Tirages par carte, pour « Compléter ma collection ».
  const printingsByCard = useMemo(() => {
    const byCard = new Map<string, PrintingDTO[]>();
    for (const printing of catalog?.printings ?? []) byCard.set(printing.cardId, [...(byCard.get(printing.cardId) ?? []), printing]);
    return byCard;
  }, [catalog]);
  // Sideboard compris, un exemplaire possédé servant d'abord au deck principal.
  const missingCopies = owned
    ? groups.flatMap((group) =>
        group.lines.flatMap((line) => {
          const quantity = Math.max(0, line.quantity - ownedFor(group, line.cardId));
          return quantity > 0 ? [{ cardId: line.cardId, quantity }] : [];
        }),
      )
    : [];

  /**
   * Tirage ouvert pour une carte du deck : le plus logique pour ce deck (Beta pour un starter deck, Retail
   * sinon), dans la langue des cartes de l'interface.
   */
  function printingOf(source: CatalogDTO, line: DeckCardLine) {
    const printings = source.printings.filter((printing) => printing.cardId === line.cardId);
    const choice = defaultChoice(cardLanguage(locale), starterSet);
    return pickPrinting(printings, choice, starterSet)?.id ?? null;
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
  const signedIn = Boolean(user);
  // Une seule carte survolée à la fois : un état d'inclinaison partagé suffit.
  const tilt = useCardTilt<HTMLButtonElement>();

  return (
    <div className="flex flex-col gap-8">
      {owned ? (
        <div className="-mb-4 flex flex-wrap items-center gap-2 empty:hidden">
          <CompleteDeckButton missing={missingCopies} printingsByCard={printingsByCard} starterSet={starterSet} />
        </div>
      ) : null}
      {groups.map((group) => {
        const count = group.lines.reduce((sum, line) => sum + line.quantity, 0);
        const free = group.slots ? Math.max(0, group.slots - count) : 0;
        return (
        <section key={group.key} aria-labelledby={`deck-${group.key}`}>
          <h2 id={`deck-${group.key}`} className="mb-3 flex items-baseline gap-2 border-b border-line pb-2 text-lg text-cyan">
            {group.label}
            <span className="font-mono text-sm text-muted tabular-nums">{group.slots ? `${count}/${group.slots}` : count}</span>
          </h2>
          <ul className={`grid gap-3 sm:gap-4 ${group.key === "Legend" ? "grid-cols-3 sm:max-w-2xl" : "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6"}`}>
            {group.lines.map((line) => {
              const missing = owned ? Math.max(0, line.quantity - ownedFor(group, line.cardId)) : 0;
              return (
                <li key={line.cardId}>
                  <button
                    type="button"
                    className="group block w-full text-left focus-visible:outline-2 focus-visible:outline-cyan"
                    onClick={() => void open(line)}
                    {...tilt}
                  >
                    <span className="card-tilt relative block">
                      {/* Exemplaires possédés au fond, manquants devant : la carte entière visible dit s'il en manque. */}
                      {Array.from({ length: line.quantity }, (_, copy) => (
                        <span
                          key={copy}
                          className={`relative block ${copy >= line.quantity - missing ? "brightness-50 grayscale" : ""}`}
                          style={copy > 0 ? { marginTop: STACK_OFFSET } : undefined}
                        >
                          {line.imagePath ? (
                            <CardImage
                              src={line.imagePath}
                              alt=""
                              loading="lazy"
                              sizes="(min-width: 1024px) 170px, (min-width: 640px) 25vw, 33vw"
                              className="aspect-[63/88] w-full rounded-lg bg-black object-contain shadow-[0_8px_24px_rgba(0,0,0,0.5)] ring-1 ring-line transition group-hover:ring-2 group-hover:ring-cyan"
                            />
                          ) : (
                            <span className="grid aspect-[63/88] w-full place-items-center rounded-lg border border-dashed border-line bg-panel p-1 text-center text-[11px] text-muted">
                              {line.name}
                            </span>
                          )}
                        </span>
                      ))}
                      {line.quantity > 1 ? (
                        <span className="absolute top-0 right-0 rounded-tr-lg rounded-bl-md border border-yellow/60 bg-black/85 px-1 font-mono text-[10px] leading-3 sm:px-1.5 sm:text-xs sm:leading-4 font-bold text-yellow tabular-nums">
                          ×{line.quantity}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-1.5 block truncate text-[12px] text-foreground/85 group-hover:text-cyan">{line.name}</span>
                    {missing > 0 ? <span className="block text-[11px] font-semibold text-yellow">{tDecks("missingCount", { n: missing })}</span> : null}
                  </button>
                </li>
              );
            })}
            {/* Places libres (sideboard) : cadres vides, l'en-tête dit déjà « n/7 ». */}
            {Array.from({ length: free }, (_, slot) => (
              <li key={`free-${slot}`} aria-hidden="true">
                <span className="block aspect-[63/88] w-full rounded-lg border border-dashed border-cyan/40 bg-panel/60" />
              </li>
            ))}
          </ul>
        </section>
        );
      })}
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
