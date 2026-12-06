"use client";

import { useTranslations } from "next-intl";
import { buttonClass } from "@/components/decks/ui";
import { useDeckPlay } from "@/components/decks/play/DeckPlayArea";

/** Bouton « Play » d'un deck : passe la page en table de jeu (visiteur compris). */
export function PlayDeckButton() {
  const t = useTranslations();
  const { start, status, disabled } = useDeckPlay();
  return (
    <>
      <button type="button" className={`${buttonClass} gap-1.5`} disabled={disabled} aria-busy={status === "loading"} onClick={start}>
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true" fill="currentColor">
          <path d="M4 2.5v11l9-5.5z" />
        </svg>
        {t("decks.play.open")}
      </button>
      {status === "error" ? (
        <p role="alert" className="w-full text-sm text-yellow">
          {t("errors.body")}
        </p>
      ) : null}
    </>
  );
}
