// Tableau des impressions d'une fiche de carte, avec un lien d'achat CardNexus propre à chaque impression.

import { getFormatter, getTranslations } from "next-intl/server";
import { HubLink, hubLinkClass } from "@/components/public-site/CardHubLinks";
import { buyTrackingAttributes } from "@/lib/client/outbound-click";
import { cardnexusHref, externalLinkRel } from "@/lib/marketplace-links";
import { hubSlug, type CardHub } from "@/lib/seo/card-hubs";
import type { PublicCard } from "@/lib/seo/public-catalog";
import type { Locale } from "@/i18n/config";

export async function CardPrintingsTable({
  locale,
  card,
  setHubs,
  artistHubs,
}: {
  locale: Locale;
  card: PublicCard;
  setHubs: Map<string, CardHub>;
  artistHubs: Map<string, CardHub>;
}) {
  const [t, format] = await Promise.all([getTranslations({ locale, namespace: "card" }), getFormatter({ locale })]);
  const formatPrice = (value: string) => format.number(Number(value), { style: "currency", currency: "EUR" });
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-lg uppercase tracking-wide text-yellow">{t("printings")}</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs text-muted">
            <tr className="border-b border-line">
              <th className="py-2 pr-3 font-normal">{t("set")}</th>
              <th className="py-2 pr-3 font-normal">{t("number")}</th>
              <th className="py-2 pr-3 font-normal">{t("rarity")}</th>
              <th className="py-2 pr-3 font-normal">{t("language")}</th>
              <th className="py-2 pr-3 font-normal">{t("artist")}</th>
              <th className="py-2 pr-3 text-right font-normal">{t("price")}</th>
              <th className="py-2 text-right font-normal">{t("buyColumn")}</th>
            </tr>
          </thead>
          <tbody>
            {card.printings.map((printing) => {
              const buy = cardnexusHref({ englishName: card.englishName, cardmarketProductId: printing.cardmarketProductId }, locale);
              return (
                <tr key={printing.id} className="border-b border-line/60">
                  <td className="py-2 pr-3">
                    <HubLink hub={setHubs.get(hubSlug(printing.setName))} locale={locale}>
                      {printing.setName}
                    </HubLink>
                  </td>
                  <td className="py-2 pr-3 font-mono">{printing.collectorNumber}</td>
                  <td className="py-2 pr-3">{printing.rarity ?? "—"}</td>
                  <td className="py-2 pr-3 uppercase">{printing.language}</td>
                  <td className="py-2 pr-3">
                    {printing.artist ? (
                      <HubLink hub={artistHubs.get(hubSlug(printing.artist))} locale={locale}>
                        {printing.artist}
                      </HubLink>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-2 pr-3 text-right font-mono">{printing.marketPrice ? formatPrice(printing.marketPrice) : "—"}</td>
                  <td className="py-2 text-right">
                    <a
                      href={buy.href}
                      target="_blank"
                      rel={externalLinkRel(buy.sponsored)}
                      aria-label={t("buyPrintingOnCardnexus", {
                        set: printing.setName,
                        number: printing.collectorNumber,
                        language: printing.language.toUpperCase(),
                      })}
                      {...buyTrackingAttributes("printing", card.slug)}
                      className={hubLinkClass}
                    >
                      CardNexus
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
