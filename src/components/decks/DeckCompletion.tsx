"use client";

import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { Bar } from "@/components/dashboard/ui";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";

/** Grisé du visuel d'un deck : 0 % manquant en couleur, 100 % manquant entièrement gris. */
export function completionFilter(share: number | null): CSSProperties | undefined {
  return share == null ? undefined : { filter: `grayscale(${1 - share})` };
}

/** Barre de complétion d'un deck (exemplaires possédés / total), pour Mes decks et les decks méta. */
export function DeckCompletion({ share }: { share: number }) {
  const t = useTranslations("decks");
  const fmt = useDisplayFormat();
  const percent = fmt.percent(share * 100);
  return (
    <div className="flex items-center gap-2 text-[12px]" role="img" aria-label={t("completion", { percent })}>
      <Bar percent={share * 100} tone={share === 1 ? "cyan" : "yellow"} thick />
      <span className={`font-mono tabular-nums ${share === 1 ? "text-gain" : "text-muted"}`}>{percent}</span>
    </div>
  );
}
