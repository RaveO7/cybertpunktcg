// Bloc Clics CardNexus de /admin/statistiques (rendu par AdminStatistics, client) : clics sur les liens d'achat,
// période seule (les filtres d'audience ne s'y appliquent pas).

import { useTranslations } from "next-intl";
import { OUTBOUND_PLACEMENTS, type OutboundPlacement } from "@/lib/api-schemas/audience";
import type { Parsed } from "@/lib/client/api";
import { RankList, StatBlock } from "./StatParts";
import { TrendChart } from "./TrendChart";

type OutboundClicks = Parsed<"adminStatisticsSchema">["outboundClicks"];

const isPlacement = (key: string): key is OutboundPlacement => (OUTBOUND_PLACEMENTS as readonly string[]).includes(key);

export function OutboundClicksBlock({ outboundClicks }: { outboundClicks: OutboundClicks }) {
  const t = useTranslations("adminStats.outboundClicks");
  const names = new Map(outboundClicks.cards.map((card) => [card.slug, card.name]));
  return (
    <StatBlock id="stats-outbound-clicks" title={t("title")} hint={t("hint")}>
      {outboundClicks.clicks.current === 0 ? (
        <p className="text-sm text-muted">{t("none")}</p>
      ) : (
        <>
          <TrendChart
            days={outboundClicks.daily.map((day) => day.day)}
            metrics={[
              { key: "clicks", label: t("clicks"), trend: outboundClicks.clicks, values: outboundClicks.daily.map((day) => day.clicks) },
              { key: "visitors", label: t("visitors"), trend: outboundClicks.visitors, values: outboundClicks.daily.map((day) => day.visitors) },
            ]}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <RankList
              title={t("placements")}
              rows={outboundClicks.placements}
              label={(key) => (isPlacement(key) ? t(`placement.${key}`) : key)}
            />
            <RankList
              title={t("cards")}
              rows={outboundClicks.cards.map((card) => ({ key: card.slug, count: card.count }))}
              label={(slug) => names.get(slug) ?? slug}
            />
          </div>
        </>
      )}
    </StatBlock>
  );
}
