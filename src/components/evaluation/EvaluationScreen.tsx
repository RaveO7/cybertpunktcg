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
import { useEvaluation } from "./use-evaluation";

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
  const { photos, cards, progress, analyse, clear, add, remove, choose } = useEvaluation(catalog);
  const fileInput = useRef<HTMLInputElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ photoId: string; cardId: string | null } | null>(null);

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
          void analyse(Array.from(event.target.files ?? []));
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
          <p>{t("working", { current: progress.done + 1, total: progress.total })}</p>
          <span className="h-1 w-full animate-pulse bg-cyan/50 motion-reduce:animate-none" aria-hidden="true" />
        </div>
      ) : null}
      {photos.length === 0 && !progress ? <p className="text-sm text-muted">{catalog || error ? t("tips") : t("loading")}</p> : null}

      {cards.length > 0 ? (
        <section className="border border-yellow/50 bg-panel p-4" aria-live="polite">
          <h2 className="text-xs uppercase tracking-[0.14em] text-muted">{t("total")}</h2>
          <p className="mt-1 text-4xl text-yellow tabular-nums">{fmt.money(total)}</p>
          <p className="mt-1 text-sm">{t("count", { n: cards.length })}</p>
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
                siblings={siblingPrintings(catalog.printings, card.printing)}
                onOpen={() => setOpenId(card.printing.id)}
                onCompare={() => setViewer({ photoId: card.photoId, cardId: card.id })}
                onChoose={(printingId) => choose(card.id, printingId)}
                onRemove={() => remove(card.id)}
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
          onOpen={() => setViewer({ photoId: photo.id, cardId: null })}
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
          lot={cards}
          printings={catalog.printings}
          cardsById={cardOf}
          initialCardId={viewer.cardId}
          onChoose={choose}
          onRemove={remove}
          onAdd={(printingId, point) => add(viewed, printingId, point)}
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
