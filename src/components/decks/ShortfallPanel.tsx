"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import { useWishlist } from "@/components/WishlistProvider";
import { BuyMissingButton } from "@/components/decks/BuyMissingButton";
import { CompleteDeckButton } from "@/components/decks/CompleteDeckButton";
import { Stat, buttonClass, copyText } from "@/components/decks/ui";
import { cardLabel, type Shortfall, type ShortfallLine } from "@/lib/deck-rules";
import type { PrintingDTO } from "@/lib/types";

type WishlistStatus = { ok: true; added: number; present: number } | { ok: false; message: string };

const missingLines = (shortfall: Shortfall) => shortfall.lines.filter((line) => line.missing > 0).sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1));
const toText = (lines: ShortfallLine[]) => lines.map((line) => `${line.missing} ${cardLabel(line.card)}`).join("\n");

/**
 * Récapitulatif en fin de deck : manquantes, prix du deck complet, reste à acheter et liste d'achat.
 * Les manquantes du sideboard sont listées à part (libellé et accent cyan), hors des chiffres du deck.
 */
export function ShortfallPanel({
  shortfall,
  sideboard,
  printingsByCard,
}: {
  shortfall: Shortfall;
  sideboard: Shortfall;
  printingsByCard: Map<string, PrintingDTO[]>;
}) {
  const fmt = useDisplayFormat();
  const t = useTranslations();
  const wishlist = useWishlist();
  const [copied, setCopied] = useState<boolean | null>(null);
  const [wishing, setWishing] = useState(false);
  const [wished, setWished] = useState<WishlistStatus | null>(null);
  if (shortfall.totalCopies === 0 && sideboard.totalCopies === 0) return null;
  const missing = missingLines(shortfall);
  const sideMissing = missingLines(sideboard);
  const complete = missing.length === 0;
  const text = [toText(missing), sideMissing.length > 0 ? `Sideboard:\n${toText(sideMissing)}` : ""].filter(Boolean).join("\n\n");

  // Tirage le moins cher de chaque carte manquante (deck et sideboard), sinon son premier tirage.
  async function addToWishlist() {
    const ids = [...missing, ...sideMissing]
      .map((line) => line.cheapestPrintingId ?? printingsByCard.get(line.card.id)?.[0]?.id)
      .filter((id): id is string => Boolean(id));
    if (ids.length === 0) return;
    setWishing(true);
    setWished(null);
    try {
      const { added, alreadyPresent } = await wishlist.addMany(ids);
      setWished({ ok: true, added, present: alreadyPresent });
    } catch (error) {
      setWished({ ok: false, message: error instanceof Error ? error.message : t("decks.failed") });
    } finally {
      setWishing(false);
    }
  }
  return (
    <section className="flex flex-col gap-2" aria-labelledby="deck-recap">
      <h2 id="deck-recap" className="hud-label">
        {t("decks.recapTitle")}
      </h2>
      {shortfall.totalCopies > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          <Stat
            label={t("decks.missingCards")}
            value={`${fmt.int(shortfall.missingCopies)}/${fmt.int(shortfall.totalCopies)}`}
            tone={complete ? "gain" : undefined}
          />
          <Stat
            label={t("decks.deckCost")}
            value={fmt.money(shortfall.deckCost)}
            hint={shortfall.deckUnpricedCopies > 0 ? t("decks.unpriced", { n: shortfall.deckUnpricedCopies }) : undefined}
          />
          <Stat
            label={t("decks.toBuy")}
            value={complete ? t("decks.complete") : fmt.money(shortfall.missingCost)}
            hint={shortfall.unpricedCopies > 0 ? t("decks.unpriced", { n: shortfall.unpricedCopies }) : undefined}
            tone={complete ? "gain" : undefined}
          />
        </div>
      ) : null}
      {missing.length > 0 || sideMissing.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {/* key : le message « liste copiée » disparaît quand les manquantes changent. */}
          <BuyMissingButton key={text} lines={[...missing, ...sideMissing]} printingsByCard={printingsByCard} />
          <button type="button" className={`${buttonClass} h-8 px-2 text-xs`} onClick={() => void copyText(text).then(setCopied)}>
            {t("decks.copyList")}
          </button>
          <button type="button" className={`${buttonClass} h-8 px-2 text-xs`} disabled={wishing} onClick={() => void addToWishlist()}>
            {t("decks.addMissingToWishlist")}
          </button>
          <CompleteDeckButton
            missing={missing.map((line) => ({ cardId: line.card.id, quantity: line.missing }))}
            printingsByCard={printingsByCard}
          />
          {copied != null ? (
            <span className={`text-xs ${copied ? "text-gain" : "text-danger"}`} aria-live="polite">
              {copied ? t("decks.copied") : t("decks.copyFailed")}
            </span>
          ) : null}
        </div>
      ) : null}
      {wished ? (
        <p role={wished.ok ? "status" : "alert"} className={`text-xs ${wished.ok ? "text-gain" : "text-danger"}`}>
          {wished.ok ? t("decks.addedToWishlist", { added: wished.added, present: wished.present }) : wished.message}
        </p>
      ) : null}
      {shortfall.totalCopies === 0 ? null : complete ? (
        <p className="border border-gain/45 bg-gain/10 px-3 py-2 text-sm text-gain sm:px-4">{t("decks.allOwned")}</p>
      ) : (
        <MissingList title={t("decks.missingTitle")} shortfall={shortfall} lines={missing} />
      )}
      {sideboard.totalCopies === 0 ? null : sideMissing.length === 0 ? (
        <p className="border border-cyan/40 bg-cyan/10 px-3 py-2 text-sm text-cyan sm:px-4">{t("decks.sideboardAllOwned")}</p>
      ) : (
        <MissingList title={t("decks.sideboardMissingTitle")} shortfall={sideboard} lines={sideMissing} sideboard />
      )}
    </section>
  );
}

/** Liste des cartes à acheter, du deck ou (accent cyan) du sideboard. */
function MissingList({
  title,
  shortfall,
  lines,
  sideboard = false,
}: {
  title: string;
  shortfall: Shortfall;
  lines: ShortfallLine[];
  sideboard?: boolean;
}) {
  const fmt = useDisplayFormat();
  const t = useTranslations();
  return (
    <div className={sideboard ? "border border-cyan/40 bg-cyan/5" : "border border-line bg-panel"}>
      <h3 className={`hud-label border-b px-3 py-2 sm:px-4 ${sideboard ? "border-cyan/30" : "border-line/60"}`}>
        {/* Couleur sur le span : .hud-label impose sa couleur au titre. */}
        <span className={sideboard ? "text-cyan" : undefined}>
          {title} · {fmt.int(shortfall.missingCopies)}
        </span>
      </h3>
      <ul className="text-sm">
        {lines.map((line) => (
          <li key={line.card.id} className="flex items-center gap-3 border-t border-line/40 px-3 py-1.5 first:border-t-0 sm:px-4">
            <span className="w-6 shrink-0 font-mono text-xs tabular-nums text-muted">×{line.missing}</span>
            <span
              className="min-w-0 flex-1 truncate"
              title={line.unitPrice != null ? `${cardLabel(line.card)} · ${t("decks.priceEach", { amount: fmt.money(line.unitPrice) })}` : cardLabel(line.card)}
            >
              {cardLabel(line.card)}
            </span>
            <span className="w-20 shrink-0 text-right font-mono text-xs tabular-nums">{line.cost != null ? fmt.money(line.cost) : t("decks.noPrice")}</span>
          </li>
        ))}
      </ul>
      <p className={`flex items-center justify-between gap-3 border-t px-3 py-2 text-sm sm:px-4 ${sideboard ? "border-cyan/30" : "border-line/60"}`}>
        <span className="text-[12px] text-muted">{t("decks.missingHint")}</span>
        <span className="font-mono tabular-nums">{fmt.money(shortfall.missingCost)}</span>
      </p>
    </div>
  );
}
