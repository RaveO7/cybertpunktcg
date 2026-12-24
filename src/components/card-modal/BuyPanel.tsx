"use client";

import { useLocale, useTranslations } from "next-intl";
import { BuyLink } from "@/components/BuyButton";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import { intlLocale } from "@/i18n/config";
import { buyTrackingAttributes } from "@/lib/client/outbound-click";
import { marketplaceLinks } from "@/lib/marketplace-links";
import type { CardDTO, PrintingDTO } from "@/lib/types";

/**
 * Achat de l'impression affichée : CardNexus, ou TCGplayer quand les prix s'affichent en dollars (même règle que la
 * liste de souhaits), avec le prix de l'annonce CardNexus la moins chère s'il est connu. Les clics CardNexus sont mesurés (emplacement « modal », cf. specs/site/outbound-clicks).
 */
export function BuyPanel({ card, printing, titleId }: { card: CardDTO; printing: PrintingDTO; titleId: string }) {
  const t = useTranslations("modal");
  const locale = useLocale();
  const fmt = useDisplayFormat();
  const link = marketplaceLinks(card, printing, locale, fmt.currency).find((entry) => entry.id === "cardnexus" || entry.id === "tcgplayer");
  if (!link) return null;
  const price = link.id === "cardnexus" ? printing.cardnexusPrice : undefined;
  return (
    <section
      className="hud-panel order-7 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between md:order-none"
      aria-labelledby={`${titleId}-buy`}
    >
      <div className="min-w-0">
        <h3 id={`${titleId}-buy`} className="hud-label text-cyan">
          {t("buyTitle")}
        </h3>
        {price ? (
          <>
            {/* Prix des annonces, toujours en € : la monnaie dans laquelle elles sont vendues. */}
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
              {t("buyFrom", { price: fmt.money(Number(price.amount), "EUR") })}
            </p>
            <p className="mt-1 text-xs text-muted">
              {t("buyFromHint", {
                date: new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", timeZone: "UTC" }).format(
                  new Date(`${price.day}T00:00:00.000Z`),
                ),
              })}
            </p>
          </>
        ) : (
          <p className="mt-1 text-sm text-muted">{t("buyHint", { site: link.label })}</p>
        )}
      </div>
      <BuyLink
        href={link.href}
        sponsored={link.sponsored}
        {...(link.id === "cardnexus" ? buyTrackingAttributes("modal", card.slug) : {})}
      >
        {t("buyOn", { site: link.label })}
      </BuyLink>
    </section>
  );
}
