"use client";

import { useEffect, useRef } from "react";
import { isModalOpen } from "@/components/use-modal";

/**
 * Échap quitte un mode d'édition de la page (mode ajout, édition de deck). Une fenêtre ouverte garde
 * Échap pour elle, et un champ de saisie aussi (Échap y vide la recherche).
 */
export function useEscapeToExit(active: boolean, onExit: () => void) {
  const onExitRef = useRef(onExit);
  useEffect(() => {
    onExitRef.current = onExit;
  });

  useEffect(() => {
    if (!active) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || isModalOpen()) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) {
        return;
      }
      event.preventDefault();
      onExitRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);
}
