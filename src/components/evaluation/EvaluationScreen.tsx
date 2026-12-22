"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import { OverlaySkeleton, ScreenError } from "@/components/site/ScreenSkeleton";
import { Link } from "@/i18n/navigation";
import { printingsPriceTotal } from "@/lib/cards/pricing";
import { printingTitle, siblingPrintings } from "@/lib/cards/printings";
import { EvaluatedPhoto } from "./EvaluatedPhoto";
import { EvaluationRow } from "./EvaluationRow";
import { MissedRow } from "./MissedRow";
import { type MissedCard, useEvaluation } from "./use-evaluation";

const PhotoDialog = dynamic(() => import("./PhotoDialog").then((module) => module.PhotoDialog), {
  loading: () => <OverlaySkeleton />,
});
const CardModal = dynamic(() => import("./EvaluationCardModal").then((module) => module.EvaluationCardModal), {
  loading: () => <OverlaySkeleton />,
});

/** Évaluation d'un lot d'après des photos : prix total, puis chaque carte reconnue avec son prix. */
export function EvaluationScreen() {
  const t = useTranslations("evaluation");
  const fmt = useDisplayFormat();
  const { catalog, error, retry, items, saveLine, patchLine, deleteLine, pendingIds } = useCollection();
  const { photos, cards, missed, progress, waiting, analyse, retry: retryPhotos, clear, suggest, dismiss, add, remove, choose } = useEvaluation(catalog);
  const fileInput = useRef<HTMLInputElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ photoId: string; cardId: string | null; missed: MissedCard | null } | null>(null);

  const { total, unpriced } = printingsPriceTotal(cards.map(({ printing }) => printing));
  const cardOf = new Map(catalog?.cards.map((card) => [card.id, card]));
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
        disabled={!catalog || progress !== null}
        onClick={() => fileInput.current?.click()}
        className="h-12 w-full bg-yellow text-sm font-semibold text-black hover:brightness-110 disabled:opacity-60"
      >
        {photos.length > 0 ? t("add") : t("choose")}
      </button>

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
          <button type="button" onClick={() => void retryPhotos()} className="h-11 border border-cyan text-cyan hover:bg-cyan/10">
            {t("retry")}
          </button>
        </div>
      ) : null}
      {photos.length === 0 && !progress && waiting === 0 ? <p className="text-sm text-muted">{catalog || error ? t("tips") : t("loading")}</p> : null}

      {cards.length > 0 ? (
        <section className="border border-yellow/50 bg-panel p-4" aria-live="polite">
          <h2 className="text-xs uppercase tracking-[0.14em] text-muted">{t("total")}</h2>
          <p className="mt-1 text-4xl text-yellow tabular-nums">{fmt.money(total)}</p>
          <p className="mt-1 text-sm">{t("count", { n: cards.length })}</p>
          {missed.length > 0 ? (
            <p className="text-sm text-danger">{t("missed", { n: missed.length })}</p>
          ) : null}
          {unpriced > 0 ? <p className="text-sm text-yellow">{t("unpriced", { n: unpriced })}</p> : null}
          <p className="mt-2 text-xs text-muted">{t("disclaimer")}</p>
        </section>
      ) : null}

      {catalog && cards.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xs uppercase tracking-[0.14em] text-muted">{t("list")}</h2>
          <ul className="flex flex-col border border-line bg-panel">
            {cards.map((card) => (
              <EvaluationRow
                key={card.id}
                card={card}
                title={printingTitle(cardOf.get(card.printing.cardId), card.printing)}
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
          cards={cards.filter((card) => card.photoId === photo.id)}
          missed={missed.filter(({ photoId }) => photoId === photo.id)}
          onOpen={() => setViewer({ photoId: photo.id, cardId: null, missed: null })}
        />
      ))}

      {photos.length > 0 && !progress ? (
        <button type="button" onClick={clear} className="h-12 w-full border border-line text-sm text-muted hover:border-danger hover:text-danger">
          {t("clear")}
        </button>
      ) : null}

      {catalog && viewer && viewed?.status === "ok" ? (
        <PhotoDialog
          photo={viewed}
          number={viewedIndex + 1}
          cards={cards.filter((card) => card.photoId === viewed.id)}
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
          ownedIds={new Set(items.map((item) => item.printingId))}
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
