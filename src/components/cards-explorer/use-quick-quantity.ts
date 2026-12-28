"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { CollectionContextValue } from "@/components/collection/types";
import { isPlainLine, planRemoval } from "@/lib/cards/quick-quantity";
import { lineDate } from "@/lib/collection-line";
import type { CollectionItemDTO } from "@/lib/types";

/** Délai après le dernier clic : une série de + part en un seul envoi (même délai que QuantityStepper). */
const COMMIT_DELAY_MS = 350;
const NOTICE_MS = 8_000;

export type QuickNotice =
  | { status: "saved"; printingId: string; delta: number; undo: () => Promise<void> }
  | { status: "error"; message: string };

type QuickQuantityOptions = Pick<CollectionContextValue, "saveLine" | "patchLine"> & {
  items: CollectionItemDTO[];
  /** État des exemplaires ajoutés (réglages de l'utilisateur). */
  conditionCode: string;
  openPrinting: (printingId: string) => void;
};

/**
 * − et + des tuiles : la quantité change tout de suite à l'écran et part au serveur une fois les clics terminés.
 * Un + ajoute un exemplaire sans prix ni date ; un − qui obligerait à choisir entre plusieurs achats ouvre la fiche.
 */
export function useQuickQuantity(options: QuickQuantityOptions) {
  const t = useTranslations("cards");
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  // Écart affiché par carte, par rapport à la collection : clics pas encore envoyés et ajouts en cours d'envoi.
  const [deltas, setDeltas] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<QuickNotice | null>(null);
  const clicks = useRef(new Map<string, number>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const sending = useRef(new Set<string>());

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const linesOf = (printingId: string) => latest.current.items.filter((item) => item.printingId === printingId);

  function shift(printingId: string, amount: number) {
    setDeltas((current) => {
      const { [printingId]: before = 0, ...others } = current;
      const next = before + amount;
      return next === 0 ? others : { ...others, [printingId]: next };
    });
  }

  function showError(error: unknown) {
    setNotice({ status: "error", message: error instanceof Error ? error.message : t("addFailed") });
  }

  async function add(printingId: string, count: number) {
    const { conditionCode, saveLine } = latest.current;
    try {
      await saveLine({ printingId, conditionCode, quantity: count, purchasePrice: null, purchasedAt: null, notes: null, mode: "add" });
    } finally {
      shift(printingId, -count);
    }
    const undo = async () => {
      const line = linesOf(printingId).find((item) => item.conditionCode === conditionCode && isPlainLine(item));
      if (line) await latest.current.patchLine(line.id, { quantity: Math.max(0, line.quantity - count) });
    };
    setNotice({ status: "saved", printingId, delta: count, undo });
  }

  async function remove(printingId: string, count: number) {
    const { conditionCode, patchLine, openPrinting } = latest.current;
    const removals = planRemoval(linesOf(printingId), conditionCode, count);
    // patchLine met la collection à jour sans attendre le serveur : l'écart affiché est rendu en même temps.
    shift(printingId, count);
    if (!removals) {
      openPrinting(printingId);
      return;
    }
    await Promise.all(removals.map(({ line, count: taken }) => patchLine(line.id, { quantity: line.quantity - taken })));
    const undo = async () => {
      for (const { line, count: taken } of removals) {
        await latest.current.saveLine({
          printingId,
          conditionCode: line.conditionCode,
          quantity: taken,
          purchasePrice: line.purchasePrice,
          purchaseCurrency: line.purchaseCurrency,
          purchasedAt: lineDate(line.purchasedAt),
          notes: line.notes,
          mode: "add",
        });
      }
    };
    setNotice({ status: "saved", printingId, delta: -count, undo });
  }

  function schedule(printingId: string) {
    clearTimeout(timers.current.get(printingId));
    timers.current.set(printingId, setTimeout(() => void commit(printingId), COMMIT_DELAY_MS));
  }

  async function commit(printingId: string) {
    // Un envoi à la fois par carte : le suivant part de la collection à jour.
    if (sending.current.has(printingId)) return;
    const delta = clicks.current.get(printingId) ?? 0;
    clicks.current.delete(printingId);
    if (delta === 0) return;
    sending.current.add(printingId);
    try {
      await (delta > 0 ? add(printingId, delta) : remove(printingId, -delta));
    } catch (error) {
      showError(error);
    } finally {
      sending.current.delete(printingId);
      if (clicks.current.has(printingId)) schedule(printingId);
    }
  }

  function step(printingId: string, amount: 1 | -1) {
    const next = (clicks.current.get(printingId) ?? 0) + amount;
    const settled = !sending.current.has(printingId);
    if (next < 0 && settled && !planRemoval(linesOf(printingId), latest.current.conditionCode, -next)) {
      latest.current.openPrinting(printingId);
      return;
    }
    clicks.current.set(printingId, next);
    shift(printingId, amount);
    schedule(printingId);
  }

  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });
  // Quitter la page pendant le délai ne doit pas perdre les derniers clics.
  useEffect(() => {
    const pendingTimers = timers.current;
    return () => {
      for (const [printingId, timer] of pendingTimers) {
        clearTimeout(timer);
        void commitRef.current(printingId);
      }
    };
  }, []);

  function undo() {
    if (notice?.status !== "saved") return;
    setNotice(null);
    notice.undo().catch(showError);
  }

  return { deltas, notice, step, undo };
}
