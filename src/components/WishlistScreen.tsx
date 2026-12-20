"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useNumberFormat } from "@/i18n/number-format";
import { Link } from "@/i18n/navigation";
import { CardImage } from "@/components/CardImage";
import { useCollection } from "@/components/CollectionProvider";
import { PushPrompt } from "@/components/PushNotifications";
import { useDisplayCurrency } from "@/components/pricing/use-display-currency";
import { TrendBadge } from "@/components/TrendBadge";
import { useWishlist } from "@/components/WishlistProvider";
import { ScreenError, ScreenSkeleton, SkeletonBlock, SkeletonRows } from "@/components/site/ScreenSkeleton";
import { intlLocale } from "@/i18n/config";
import { priceMovement, wishlistTargetReached } from "@/lib/cards/pricing";
import { printingTitle } from "@/lib/cards/printings";
import { buyTrackingAttributes } from "@/lib/client/outbound-click";
import { externalLinkRel, marketplaceLinks } from "@/lib/marketplace-links";
import type { CardDTO, PrintingDTO, WishlistItemDTO } from "@/lib/types";

type Row = {
  item: WishlistItemDTO;
  printing: PrintingDTO;
  card: CardDTO | undefined;
  title: string;
  market: number | null;
  previous: number | null;
  target: number | null;
  reached: boolean;
  owned: number;
};

const toAmount = (value: string | null | undefined) => {
  if (value == null || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
};

/** Cibles atteintes d'abord, puis les plus proches de leur cible, puis les cartes sans cible. */
function compareRows(a: Row, b: Row, locale: string) {
  if (a.reached !== b.reached) return a.reached ? -1 : 1;
  const gap = (row: Row) => (row.target && row.market != null ? row.market / row.target : Number.POSITIVE_INFINITY);
  return gap(a) - gap(b) || a.title.localeCompare(b.title, locale);
}

export function WishlistScreen() {
  const fmt = useNumberFormat();
  const t = useTranslations();
  const locale = useLocale();
  const { catalog, items: collection, ready: collectionReady, error, retry } = useCollection();
  const wishlist = useWishlist();
  const { acknowledge } = wishlist;
  // Alertes nouvelles à l'ouverture : restent signalées le temps de la visite, puis sont marquées vues.
  const [freshIds, setFreshIds] = useState<Set<string> | null>(null);

  if (wishlist.ready && freshIds === null) {
    setFreshIds(new Set(wishlist.items.filter((item) => item.alertAt && !item.alertSeen).map((item) => item.id)));
  }

  useEffect(() => {
    if (freshIds && freshIds.size > 0) void acknowledge();
  }, [acknowledge, freshIds]);

  const rows = useMemo(() => {
    if (!catalog) return [];
    const printings = new Map(catalog.printings.map((printing) => [printing.id, printing]));
    const cards = new Map(catalog.cards.map((card) => [card.id, card]));
    const owned = new Map<string, number>();
    for (const line of collection) owned.set(line.printingId, (owned.get(line.printingId) ?? 0) + line.quantity);
    const result: Row[] = [];
    for (const item of wishlist.items) {
      const printing = printings.get(item.printingId);
      if (!printing) continue;
      const card = cards.get(printing.cardId);
      // Les alertes restent sur le prix Cardmarket en € (pas la monnaie d'affichage).
      const market = toAmount(printing.cardmarketPrice);
      const target = toAmount(item.targetPrice);
      result.push({
        item,
        printing,
        card,
        title: printingTitle(card, printing),
        market,
        previous: toAmount(printing.previousCardmarketPrice),
        target,
        reached: wishlistTargetReached(target, market),
        owned: owned.get(printing.id) ?? 0,
      });
    }
    return result.sort((a, b) => compareRows(a, b, locale));
  }, [catalog, collection, wishlist.items, locale]);

  const failure = error
    ? { message: error, retry }
    : wishlist.error
      ? { message: t("errors.request.loadWishlist"), retry: wishlist.retry }
      : null;
  if (failure) {
    return (
      <div className="mx-auto w-full max-w-[1100px] px-3 py-4 sm:px-4 sm:py-6">
        <ScreenError message={failure.message} onRetry={failure.retry} />
      </div>
    );
  }
  if (!collectionReady || !catalog || !wishlist.ready) return <WishlistSkeleton />;

  const reachedCount = rows.filter((row) => row.reached).length;
  const total = rows.reduce((sum, row) => sum + (row.market ?? 0), 0);
  const dateFormat = new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short" });

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1100px] flex-col gap-5 px-3 py-4 sm:gap-6 sm:px-4 sm:py-6">
      <div>
        <h1 className="text-2xl text-yellow sm:text-4xl">{t("wishlist.title")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">{t("wishlist.subtitle")}</p>
      </div>

      {rows.some((row) => row.target != null) ? (
        <PushPrompt prompt={t("wishlist.pushPrompt")} storageKey="cptcg-push-prompt-dismissed" />
      ) : null}

      {rows.length === 0 ? (
        <div className="flex flex-col items-start gap-3 border border-line bg-panel p-5">
          <p className="text-sm text-muted">{t("wishlist.empty")}</p>
          <Link
            href="/cards"
            className="inline-flex h-11 items-center bg-yellow px-4 text-sm font-semibold text-black hover:brightness-110"
          >
            {t("wishlist.browse")}
          </Link>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-3 gap-2 sm:gap-3">
            <Stat label={t("wishlist.statCards")} value={fmt.int(rows.length)} />
            <Stat
              label={t("wishlist.statReached")}
              value={fmt.int(reachedCount)}
              tone={reachedCount > 0 ? "gain" : undefined}
            />
            <Stat label={t("wishlist.statTotal")} value={total > 0 ? fmt.money(total) : "—"} />
          </section>

          <ul className="flex flex-col border border-line bg-panel">
            {rows.map((row) => (
              <WishRow
                key={`${row.item.id}:${row.item.targetPrice ?? ""}`}
                row={row}
                fresh={freshIds?.has(row.item.id) ?? false}
                since={row.reached && row.item.alertAt ? dateFormat.format(new Date(row.item.alertAt)) : null}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "gain" }) {
  return (
    <div className="min-w-0 border border-line bg-panel px-3 py-3 sm:px-4">
      <p className="truncate text-xs tracking-[0.12em] text-muted uppercase">{label}</p>
      <p className={`mt-2 text-xl sm:text-2xl ${tone === "gain" ? "text-gain" : "text-foreground"}`}>{value}</p>
    </div>
  );
}

function WishRow({ row, fresh, since }: { row: Row; fresh: boolean; since: string | null }) {
  const fmt = useNumberFormat();
  const t = useTranslations();
  const locale = useLocale();
  const { currency } = useDisplayCurrency();
  const { patch, remove } = useWishlist();
  const [target, setTarget] = useState(row.item.targetPrice ?? "");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const movement = priceMovement(row.market, row.previous);
  const gap = row.target != null && row.market != null && !row.reached ? row.market - row.target : null;

  async function run(action: () => Promise<void>) {
    setPending(true);
    setMessage(null);
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("wishlist.failed"));
    } finally {
      setPending(false);
    }
  }

  function commitTarget() {
    const next = target.trim();
    if (next === (row.item.targetPrice ?? "")) return;
    void run(() => patch(row.item.id, { targetPrice: next || null }));
  }

  return (
    <li
      className={`flex flex-col gap-3 border-t border-line/60 p-3 first:border-t-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4 sm:px-4 ${
        row.reached ? "bg-gain/5" : ""
      }`}
    >
      <Link
        href={{ pathname: "/cards", query: { printing: row.printing.id } }}
        className="flex min-w-0 flex-1 items-center gap-3 hover:text-cyan"
        aria-label={t("wishlist.openCard", { name: row.title })}
      >
        {row.printing.imagePath ? (
          <CardImage src={row.printing.imagePath} alt="" className="h-16 w-12 shrink-0 bg-black object-contain" loading="lazy" />
        ) : (
          <span className="grid h-16 w-12 shrink-0 place-items-center bg-black text-[10px] text-muted">N/A</span>
        )}
        <span className="min-w-0">
          <span className="block font-mono text-xs text-muted">
            #{row.printing.collectorNumber} · {row.printing.setName}
          </span>
          <span className="block truncate">{row.title}</span>
          <span className="mt-1 flex flex-wrap gap-1.5">
            {row.reached ? (
              <span className="inline-flex h-5 items-center border border-gain/45 bg-gain/10 px-1.5 text-[12px] text-gain">
                {since ? t("wishlist.reachedSince", { date: since }) : t("wishlist.targetReached")}
              </span>
            ) : null}
            {fresh ? (
              <span className="inline-flex h-5 items-center bg-yellow px-1.5 text-[12px] font-semibold text-black">
                {t("wishlist.alertNew")}
              </span>
            ) : null}
            {row.owned > 0 ? (
              <span className="inline-flex h-5 items-center border border-line px-1.5 text-[12px] text-muted">
                {t("wishlist.owned", { n: fmt.int(row.owned) })}
              </span>
            ) : null}
          </span>
        </span>
      </Link>

      <div className="flex items-end gap-3 sm:shrink-0">
        <div className="min-w-[6.5rem]">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{t("wishlist.currentPrice")}</p>
          <p className="flex items-baseline gap-1.5 font-mono text-sm tabular-nums">
            {row.market != null ? fmt.money(row.market) : t("wishlist.noPrice")}
            {movement === "up" || movement === "down" ? <TrendBadge delta={movement} /> : null}
          </p>
          {gap != null ? <p className="font-mono text-[12px] text-muted">{t("wishlist.gap", { amount: fmt.money(gap) })}</p> : null}
        </div>
        <label className="w-28">
          <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{t("wishlist.targetPrice")}</span>
          <span className="flex h-10 border border-line-field bg-background focus-within:border-cyan focus-within:ring-1 focus-within:ring-cyan">
            <input
              className="min-w-0 flex-1 bg-transparent px-2.5 font-mono text-sm outline-none"
              inputMode="decimal"
              placeholder="—"
              value={target}
              disabled={pending}
              onChange={(event) => setTarget(event.target.value)}
              onBlur={commitTarget}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
            <span className="grid place-items-center border-l border-line bg-panel px-1.5 font-mono text-xs text-muted">€</span>
          </span>
        </label>
        <button
          type="button"
          disabled={pending}
          onClick={() => void run(() => remove(row.item.id))}
          className="grid h-10 w-10 shrink-0 place-items-center border border-line text-muted transition hover:border-danger hover:text-danger focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-danger disabled:opacity-50"
          aria-label={t("wishlist.removeCard", { name: row.title })}
          title={t("wishlist.remove")}
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />
          </svg>
        </button>
      </div>
      <nav aria-label={t("wishlist.buyOn", { name: row.title })} className="flex flex-wrap items-center gap-1.5 sm:basis-full">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{t("wishlist.buy")}</span>
        {marketplaceLinks(row.card, row.printing, locale, currency).map((link) => (
          <a
            key={link.id}
            href={link.href}
            target="_blank"
            rel={externalLinkRel(link.sponsored)}
            {...(link.id === "cardnexus" && row.card ? buyTrackingAttributes("wishlist", row.card.slug) : {})}
            className="inline-flex h-8 items-center border border-line px-2.5 text-xs text-muted transition hover:border-cyan hover:text-cyan focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan"
          >
            {link.label}
          </a>
        ))}
      </nav>
      {message ? (
        <p role="alert" className="text-sm text-danger sm:basis-full">
          {message}
        </p>
      ) : null}
    </li>
  );
}

/** Squelette de la liste de souhaits : titre, trois chiffres et les lignes. */
function WishlistSkeleton() {
  return (
    <ScreenSkeleton className="mx-auto flex w-full min-w-0 max-w-[1100px] flex-col gap-5 px-3 py-4 sm:gap-6 sm:px-4 sm:py-6">
      <div className="flex flex-col gap-2">
        <SkeletonBlock className="h-8 w-56 sm:h-10" />
        <SkeletonBlock className="h-4 w-full max-w-2xl" />
      </div>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {Array.from({ length: 3 }, (_, index) => (
          <SkeletonBlock key={index} className="h-16" />
        ))}
      </div>
      <SkeletonRows rows={5} />
    </ScreenSkeleton>
  );
}
