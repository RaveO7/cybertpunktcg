"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { usePreferences } from "@/components/PreferencesProvider";
import { cardsToAdd, lotLines } from "./lot-lines";
import type { EvaluatedCard, UnpicturedCard } from "./use-evaluation";

type Status = { step: "idle" } | { step: "saving" } | { step: "added"; count: number } | { step: "failed"; message: string };

/** Ajoute tout le lot à la collection. Une carte déjà ajoutée ne l'est pas une seconde fois quand le lot s'agrandit. */
export function AddLotButton({ cards, disabled }: { cards: (EvaluatedCard | UnpicturedCard)[]; disabled: boolean }) {
  const t = useTranslations("evaluation");
  const { saveBatch } = useCollection();
  const { prefs } = usePreferences();
  /** Exemplaires déjà ajoutés, par impression. */
  const [added, setAdded] = useState<ReadonlyMap<string, number>>(new Map());
  const [status, setStatus] = useState<Status>({ step: "idle" });

  const remaining = cardsToAdd(cards, added);
  const uncertain = remaining.filter((card) => "uncertain" in card && card.uncertain).length;

  async function addAll() {
    setStatus({ step: "saving" });
    try {
      const lines = lotLines(remaining);
      await saveBatch({ conditionCode: prefs.condition, lines });
      setAdded((current) => new Map([...current, ...lines.map(({ printingId, quantity }) => [printingId, (current.get(printingId) ?? 0) + quantity] as const)]));
      setStatus({ step: "added", count: remaining.length });
    } catch (error) {
      setStatus({ step: "failed", message: error instanceof Error ? error.message : String(error) });
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {remaining.length > 0 ? (
        <>
          <button
            type="button"
            disabled={disabled || status.step === "saving"}
            onClick={() => void addAll()}
            className="min-h-12 w-full border border-cyan px-3 text-sm font-semibold text-cyan hover:bg-cyan/10 disabled:opacity-60"
          >
            {status.step === "saving" ? t("addingLot") : t("addLot", { n: remaining.length })}
          </button>
          {uncertain > 0 ? <p className="text-sm text-yellow">{t("addLotUncertain", { n: uncertain })}</p> : null}
          <p className="text-xs text-muted">{t("addLotHint", { condition: prefs.condition })}</p>
        </>
      ) : null}
      {status.step === "added" ? (
        <p role="status" className="text-sm text-cyan">
          {t("lotAdded", { n: status.count })}
        </p>
      ) : null}
      {status.step === "failed" ? (
        <p role="alert" className="text-sm text-danger">
          {status.message}
        </p>
      ) : null}
    </div>
  );
}
