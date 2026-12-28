"use client";

import { useTranslations } from "next-intl";
import type { QuickNotice } from "@/components/cards-explorer/use-quick-quantity";

/** Confirmation d'un − ou d'un + de la grille, avec « Annuler ». Zone annoncée, présente même vide. */
export function QuickNoticeBar({ notice, title, onUndo }: { notice: QuickNotice | null; title: string; onUndo: () => void }) {
  const t = useTranslations("cards");
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--app-bottom-nav)+0.75rem)] z-30 flex justify-center px-4">
      <div role="status" className="max-w-full">
        {notice ? (
          <div
            className={`pointer-events-auto flex min-h-12 max-w-md items-center gap-3 border bg-panel px-4 text-sm shadow-[0_8px_24px_rgba(0,0,0,0.55)] ${
              notice.status === "error" ? "border-danger text-danger" : "border-yellow/60"
            }`}
          >
            {notice.status === "error" ? (
              <p className="py-2">{notice.message}</p>
            ) : (
              <>
                <p className="min-w-0 truncate py-2">
                  {t(notice.delta > 0 ? "quickAdded" : "quickRemoved", { n: Math.abs(notice.delta), title })}
                </p>
                <button type="button" onClick={onUndo} className="-mr-2 min-h-11 shrink-0 px-2 font-semibold text-cyan hover:underline">
                  {t("undo")}
                </button>
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
