"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { AddCardsSheet } from "./AddCardsSheet";

/** Bouton « Ajouter » de l'en-tête : toutes les façons d'ajouter des cartes au même endroit. */
export function AddCardsButton() {
  const t = useTranslations("cards.add");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="ml-auto inline-flex h-10 shrink-0 items-center gap-1.5 bg-yellow px-3 text-sm font-semibold text-black hover:brightness-110 sm:ml-0"
      >
        <span aria-hidden="true">+</span>
        {t("button")}
      </button>
      {/* Hors de l'en-tête, dont l'empilement passerait sous la barre d'onglets. */}
      {open ? createPortal(<AddCardsSheet onClose={() => setOpen(false)} />, document.body) : null}
    </>
  );
}
