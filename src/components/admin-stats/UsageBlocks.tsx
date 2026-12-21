"use client";

// Blocs Usage et Parcours de /admin/statistiques (cf. specs/admin/statistics).

import { useFormatter, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { Parsed } from "@/lib/client/api";
import { RankList, StatBlock, StatGrid, StatTile } from "./StatParts";

type Statistics = Parsed<"adminStatisticsSchema">;

export function UsageBlock({ usage }: { usage: Statistics["usage"] }) {
  const t = useTranslations("adminStats.usage");
  return (
    <StatBlock
      id="stats-usage"
      title={t("title")}
      hint={t("hint")}
      actions={
        <Link href="/admin/statistiques/clics" className="text-sm text-cyan underline-offset-4 hover:underline">
          {t("clickMap")} →
        </Link>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <RankList title={t("searches")} rows={usage.searches} />
        <RankList title={t("emptySearches")} rows={usage.emptySearches} />
        <RankList title={t("cardsViewed")} rows={usage.cardsViewed} />
        <RankList title={t("filters")} rows={usage.filters} />
        <RankList title={t("collectionAdds")} rows={usage.collectionAdds} />
        <RankList title={t("wishlistAdds")} rows={usage.wishlistAdds} />
      </div>
      <StatGrid>
        <StatTile label={t("collectionImports")} trend={usage.collectionImports} />
        <StatTile label={t("deckImports")} trend={usage.deckImports} />
      </StatGrid>
    </StatBlock>
  );
}

export function JourneyBlock({ journey }: { journey: Statistics["journey"] }) {
  const t = useTranslations("adminStats.journey");
  const format = useFormatter();
  const share = (part: number, whole: number) => (whole ? format.number(part / whole, { style: "percent", maximumFractionDigits: 0 }) : "—");
  return (
    <StatBlock id="stats-journey" title={t("title")} hint={t("hint")}>
      <StatGrid>
        <StatTile label={t("signups")} value={journey.signups} />
        <StatTile label={t("withCard")} value={journey.withCard} hint={share(journey.withCard, journey.signups)} />
        <StatTile label={t("withDeck")} value={journey.withDeck} hint={share(journey.withDeck, journey.signups)} />
      </StatGrid>
      <ul className="flex flex-col gap-1 text-xs text-muted">
        {journey.returned.map((row) => (
          <li key={row.days}>
            {t("returned", { days: row.days, share: share(row.returned, row.eligible), returned: row.returned, eligible: row.eligible })}
          </li>
        ))}
      </ul>
    </StatBlock>
  );
}
