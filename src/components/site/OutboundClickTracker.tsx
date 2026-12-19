"use client";

import { useLocale } from "next-intl";
import { useEffect } from "react";
import { outboundClickBody } from "@/lib/client/outbound-click";

/**
 * Clics sur les liens d'achat CardNexus (cf. specs/site/outbound-clicks) : un seul écouteur pour tout le site, qui
 * repère les éléments marqués `data-buy-placement` (liens des pages serveur compris). Bouton principal, clavier
 * (Entrée déclenche `click`) et bouton du milieu (`auxclick`). Envoi immédiat par `sendBeacon`, sans attendre de
 * réponse : la page de CardNexus s'ouvre sans délai, et un échec reste invisible.
 */
export function OutboundClickTracker() {
  const locale = useLocale();

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.type === "auxclick" && event.button !== 1) return;
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-buy-placement]") : null;
      const body = target ? outboundClickBody(target.dataset, locale) : null;
      if (body) navigator.sendBeacon("/api/stats/outbound", JSON.stringify(body));
    }
    document.addEventListener("click", onClick);
    document.addEventListener("auxclick", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("auxclick", onClick);
    };
  }, [locale]);

  return null;
}
