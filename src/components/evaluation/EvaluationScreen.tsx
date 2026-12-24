"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { usePreferences } from "@/components/PreferencesProvider";
import { OverlaySkeleton, ScreenError } from "@/components/site/ScreenSkeleton";
import { Link } from "@/i18n/navigation";
import { aggregateCollection } from "@/lib/cards/collection-stats";
import { preferredLanguage } from "@/lib/cards/default-printing";
import { printingTitle, siblingPrintings } from "@/lib/cards/printings";
import { AddLotButton } from "./AddLotButton";
import { AddWithoutPhoto } from "./AddWithoutPhoto";
import { EvaluatedPhoto } from "./EvaluatedPhoto";
import { EvaluationRow } from "./EvaluationRow";
import { EvaluationTotal } from "./EvaluationTotal";
import { mainLanguage } from "./main-language";
import { DEFAULT_LOT_VIEW, viewLot } from "./lot-view";
import { ListingForm } from "./ListingForm";
import { LotFilters } from "./LotFilters";
import { MissedRow } from "./MissedRow";
import { UnpicturedRow } from "./UnpicturedRow";
import { type MissedCard, useEvaluation } from "./use-evaluation";
import { useListing } from "./use-listing";

const PhotoDialog = dynamic(() => import("./PhotoDialog").then((module) => module.PhotoDialog), {
  loading: () => <OverlaySkeleton />,
});
const CardModal = dynamic(() => import("./EvaluationCardModal").then((module) => module.EvaluationCardModal), {
  loading: () => <OverlaySkeleton />,
});

/** Évaluation d'un lot d'après des photos : prix total, puis chaque carte reconnue avec son prix. */
export function EvaluationScreen() {
  const t = useTranslations("evaluation");
  const locale = useLocale();
  const { catalog, error, retry, items, saveLine, patchLine, deleteLine, pendingIds } = useCollection();
  const { prefs } = usePreferences();
  const {
    photos, cards, pictured, repeats, unpictured, missed, progress, waiting, analyse, retry: retryPhotos, clear, suggest, dismiss, add, remove, choose, dropPhoto,
    addFromSet, addSingle, removeUnpictured, countRepeatsOnce, countEachPhoto,
  } = useEvaluation(catalog, prefs.shareCorrections);
  const listing = useListing(analyse, catalog !== null);
  /** Une seule analyse à la fois, photos d'une annonce comprises. */
  const busy = progress !== null || listing.state.status === "loading";
  const fileInput = useRef<HTMLInputElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ photoId: string; cardId: string | null; missed: MissedCard | null } | null>(null);

  const [view, setView] = useState(DEFAULT_LOT_VIEW);
  /** Change à chaque « Tout effacer » : le formulaire et le bouton d'ajout repartent à zéro. */
  const [lotNumber, setLotNumber] = useState(0);

  const lot = [...cards, ...unpictured].map(({ printing }) => printing);
  const owned = aggregateCollection(items);
  const ownedIds = new Set(owned.keys());
  const notOwned = [...new Set(lot)].filter(({ id }) => !ownedIds.has(id));
  const merged = pictured.length - cards.length;
  const cardOf = new Map(catalog?.cards.map((card) => [card.id, card]));
  const shownCards = catalog ? viewLot(cards, view, catalog, cardOf, owned) : [];
  const shownUnpictured = catalog ? viewLot(unpictured, view, catalog, cardOf, owned) : [];
  const opened = catalog?.printings.find((printing) => printing.id === openId);
  const openedCard = opened && cardOf.get(opened.cardId);
  const viewedIndex = photos.findIndex(({ id }) => id === viewer?.photoId);
  const viewed = photos[viewedIndex];

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-2xl flex-col gap-5 px-4 py-8">
      <div>
        <Link href="/parametres" className="text-sm text-cyan hover:underline">
          ← {t("back")}
        </Link>
        <h1 className="mt-2 text-3xl text-yellow">{t("title")}</h1>
        <p className="mt-2 text-sm text-muted">{t("intro")}</p>
      </div>

      {error ? <ScreenError message={error} onRetry={retry} /> : null}

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length > 0) void analyse(files);
          event.target.value = "";
        }}
      />
      <button
        type="button"
        disabled={!catalog || busy}
        onClick={() => fileInput.current?.click()}
        className="h-12 w-full bg-yellow text-sm font-semibold text-black hover:brightness-110 disabled:opacity-60"
      >
        {photos.length > 0 ? t("add") : t("choose")}
      </button>
      <ListingForm listing={listing} ready={catalog !== null} busy={busy} />

      {catalog ? (
        <AddWithoutPhoto
          key={lotNumber}
          catalog={catalog}
          cardsById={cardOf}
          ownedIds={ownedIds}
          language={mainLanguage(cards) ?? preferredLanguage(items, catalog.printings, locale)}
          onAddSet={addFromSet}
          onAddCard={addSingle}
        />
      ) : null}

      {progress ? (
        <div role="status" className="flex flex-col gap-2 text-sm text-cyan">
          <p>
            {progress.step === "download"
              ? t("downloading", { percent: Math.round(progress.share * 100) })
              : t("working", { current: progress.done + 1, total: progress.total })}
          </p>
          <span className="h-1 w-full animate-pulse bg-cyan/50 motion-reduce:animate-none" aria-hidden="true" />
        </div>
      ) : null}
      {waiting > 0 ? (
        <div role="alert" className="flex flex-col gap-3 border border-danger/50 p-3 text-sm text-danger">
          <p>{t("offline", { n: waiting })}</p>
          <button type="button" disabled={busy} onClick={() => void retryPhotos()} className="h-11 border border-cyan text-cyan hover:bg-cyan/10">
            {t("retry")}
          </button>
        </div>
      ) : null}
      {photos.length === 0 && lot.length === 0 && !progress && waiting === 0 ? <p className="text-sm text-muted">{catalog || error ? t("tips") : t("loading")}</p> : null}

      {lot.length > 0 ? (
        <EvaluationTotal
          printings={lot}
          notOwned={notOwned}
          analysing={busy}
          missedCards={missed.length}
          missedPhotos={waiting + listing.lost + photos.filter(({ status }) => status !== "ok").length}
        />
      ) : null}
      {merged > 0 ? (
        <div className="flex flex-col gap-1 text-sm">
          <p className="text-muted">{t("countedOnce", { n: merged })}</p>
          <button type="button" disabled={busy} onClick={countEachPhoto} className="min-h-11 self-start text-cyan hover:underline disabled:opacity-60">
            {t("countEach")}
          </button>
        </div>
      ) : null}
      {repeats > 0 ? (
        <button
          type="button"
          disabled={busy}
          onClick={countRepeatsOnce}
          className="min-h-12 w-full border border-cyan px-4 py-2 text-sm font-semibold text-cyan hover:bg-cyan/10 disabled:opacity-60"
        >
          {t("countOnce", { n: repeats })}
        </button>
      ) : null}
      {lot.length > 0 ? <AddLotButton key={`ajout-${lotNumber}`} cards={[...cards, ...unpictured]} disabled={busy} /> : null}

      {lot.length > 1 ? (
        <LotFilters view={view} canHideOwned={view.onlyNotOwned || (notOwned.length > 0 && notOwned.length < lot.length)} onChange={setView} />
      ) : null}
      {lot.length > 0 && shownCards.length + shownUnpictured.length === 0 ? <p className="text-sm text-muted">{t("noResult")}</p> : null}

      {catalog && shownCards.length + missed.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xs uppercase tracking-[0.14em] text-muted">{t("list")}</h2>
          <ul className="flex flex-col border border-line bg-panel">
            {shownCards.map((card) => (
              <EvaluationRow
                key={card.id}
                card={card}
                title={printingTitle(cardOf.get(card.printing.cardId), card.printing)}
                notOwned={!ownedIds.has(card.printing.id)}
                onOpen={() => setOpenId(card.printing.id)}
                onCompare={() => setViewer({ photoId: card.photoId, cardId: card.id, missed: null })}
                onRemove={() => remove(card.id)}
              />
            ))}
            {missed.map((entry, i) => (
              <MissedRow
                key={entry.id}
                missed={entry}
                number={i + 1}
                onIdentify={() => setViewer({ photoId: entry.photoId, cardId: null, missed: entry })}
                onDismiss={() => dismiss(entry.id)}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {photos.map((photo, i) => (
        <EvaluatedPhoto
          key={photo.id}
          photo={photo}
          number={i + 1}
          cards={pictured.filter((card) => card.photoId === photo.id)}
          missed={missed.filter(({ photoId }) => photoId === photo.id)}
          onOpen={() => setViewer({ photoId: photo.id, cardId: null, missed: null })}
          onDrop={() => dropPhoto(photo.id)}
        />
      ))}

      {shownUnpictured.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xs uppercase tracking-[0.14em] text-muted">{t("unpictured")}</h2>
          <ul className="flex flex-col border border-line bg-panel">
            {shownUnpictured.map(({ id, printing }) => (
              <UnpicturedRow
                key={id}
                printing={printing}
                title={printingTitle(cardOf.get(printing.cardId), printing)}
                notOwned={!ownedIds.has(printing.id)}
                onOpen={() => setOpenId(printing.id)}
                onRemove={() => removeUnpictured(id)}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {photos.length + lot.length > 0 && !busy ? (
        <button
          type="button"
          onClick={() => {
            clear();
            listing.reset();
            setView(DEFAULT_LOT_VIEW);
            setLotNumber((current) => current + 1);
          }}
          className="h-12 w-full border border-line text-sm text-muted hover:border-danger hover:text-danger"
        >
          {t("clear")}
        </button>
      ) : null}

      {catalog && viewer && viewed?.status === "ok" ? (
        <PhotoDialog
          photo={viewed}
          number={viewedIndex + 1}
          cards={pictured.filter((card) => card.photoId === viewed.id)}
          missed={missed.filter(({ photoId }) => photoId === viewed.id)}
          lot={cards}
          printings={catalog.printings}
          cardsById={cardOf}
          initialCardId={viewer.cardId}
          initialMissed={viewer.missed}
          onChoose={choose}
          onRemove={remove}
          onDismiss={dismiss}
          onSuggest={(quad) => suggest(viewed, quad)}
          onAdd={(printingId, quad, cropUrl) => add(viewed, printingId, quad, cropUrl)}
          onClose={() => setViewer(null)}
        />
      ) : null}
      {catalog && opened && openedCard ? (
        <CardModal
          printing={opened}
          card={openedCard}
          siblings={siblingPrintings(catalog.printings, opened)}
          items={items.filter((item) => item.printingId === opened.id)}
          conditions={catalog.conditions}
          ownedIds={ownedIds}
          onOpen={setOpenId}
          onClose={() => setOpenId(null)}
          onSave={(input) => saveLine({ ...input, printingId: opened.id, mode: "add" })}
          onPatch={patchLine}
          onDelete={deleteLine}
          pendingIds={pendingIds}
        />
      ) : null}
    </div>
  );
}
