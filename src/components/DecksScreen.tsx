"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { DeckList } from "@/components/decks/DeckList";
import { useDecks } from "@/components/decks/hooks";
import { BackLink } from "@/components/decks/ui";
import { ScreenError, ScreenSkeleton, SkeletonBlock } from "@/components/site/ScreenSkeleton";
import { usePreloadAfterLoad } from "@/components/use-preload-after-load";
import type { MetaDeckDTO } from "@/lib/meta-decks/read";
import type { PreconDeckDTO } from "@/lib/precon-decks/read";

// Éditeur et ses panneaux chargés à l'ouverture d'un deck, pas avec la liste (premier chargement plus léger),
// puis préchargés au repos pour rester disponibles hors ligne (usePreloadAfterLoad).
const loadDeckEditor = () => import("@/components/decks/DeckEditor").then((module) => module.DeckEditor);
const DeckEditor = dynamic(loadDeckEditor, { loading: () => <DecksSkeleton /> });

/** `metaDecks`, `precons` : decks méta et starter decks proposés en inspiration tant que l'utilisateur n'a aucun deck. */
export function DecksScreen({ metaDecks, precons }: { metaDecks: MetaDeckDTO[]; precons: PreconDeckDTO[] }) {
  const t = useTranslations();
  const searchParams = useSearchParams();
  const { catalog, ready: collectionReady, error: collectionError, retry, requireCatalog } = useCollection();
  const decks = useDecks();
  // Deck supprimé depuis l'éditeur : la liste s'affiche aussitôt, sans attendre que l'adresse change.
  const requestedId = searchParams.get("deck");
  const deckId = requestedId !== null && !decks.deletedIds.has(requestedId) ? requestedId : null;
  usePreloadAfterLoad(loadDeckEditor);
  const needsCatalog = Boolean(deckId) || decks.decks.length > 0;
  useEffect(() => {
    if (needsCatalog) requireCatalog();
  }, [needsCatalog, requireCatalog]);

  const failure = collectionError
    ? { message: collectionError, retry }
    : decks.error
      ? { message: decks.error, retry: decks.retry }
      : null;
  if (failure) {
    return (
      <div className="mx-auto w-full max-w-[1100px] px-3 py-4 sm:px-4 sm:py-6">
        <ScreenError message={failure.message} onRetry={failure.retry} />
      </div>
    );
  }
  if (!decks.ready) return <DecksSkeleton />;
  // Aucun deck : la liste vide s'affiche sans le catalogue, qui ne sert qu'à résumer les decks (pas chargé
  // sur cette page tant qu'il n'est pas réclamé, cf. useCatalogGate).
  if (!needsCatalog) {
    return <DeckList decks={decks.decks} catalog={null} onCreate={decks.create} onDelete={decks.remove} metaDecks={metaDecks} precons={precons} />;
  }
  if (!collectionReady || !catalog) return <DecksSkeleton />;

  if (deckId) {
    const deck = decks.decks.find((entry) => entry.id === deckId);
    if (!deck) {
      return (
        <div className="mx-auto flex w-full max-w-[1100px] flex-col items-start gap-3 px-3 py-6 sm:px-4" data-hides-page-header="">
          <p className="text-sm text-muted">{t("decks.notFound")}</p>
          <BackLink />
        </div>
      );
    }
    return <DeckEditor key={deck.id} deck={deck} catalog={catalog} onSaved={decks.replace} onDelete={decks.remove} />;
  }
  return <DeckList decks={decks.decks} catalog={catalog} onCreate={decks.create} onDelete={decks.remove} metaDecks={metaDecks} precons={precons} />;
}

/** Squelette de la grille des decks, sous l'en-tête de la page (jamais « aucun deck » avant les données). */
export function DecksSkeleton() {
  const t = useTranslations();
  return (
    <ScreenSkeleton
      label={t("decks.loading")}
      className="mx-auto flex w-full min-w-0 max-w-[1100px] flex-col px-3 pt-5 pb-24 sm:px-4 sm:pt-6 sm:pb-6"
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <SkeletonBlock key={index} className="h-48" />
        ))}
      </div>
    </ScreenSkeleton>
  );
}
