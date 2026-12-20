import { useTranslations } from "next-intl";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import type { MetaDeckStats } from "@/lib/meta-decks/parse";

/** Suite d'un classement LJD : « · Tier S · 58,1 % de victoires · 6 705 parties » (statistiques absentes omises). */
export function AppearanceStats({ stats }: { stats: MetaDeckStats }) {
  const t = useTranslations("decks");
  const fmt = useDisplayFormat();
  const parts = [
    stats.tier ? t("meta.statTier", { tier: stats.tier }) : null,
    stats.winRate != null ? t("meta.statWinRate", { rate: fmt.percent(stats.winRate, 1) }) : null,
    stats.games != null ? t("meta.statGames", { n: stats.games }) : null,
  ].filter((part) => part != null);
  return parts.map((part) => <span key={part}> · {part}</span>);
}
