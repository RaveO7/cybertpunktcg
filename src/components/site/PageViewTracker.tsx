"use client";

import { useLocale } from "next-intl";
import { useEffect } from "react";
import { useInternalPathname } from "@/i18n/useInternalPathname";
import { isExcludedPath } from "@/lib/audience/classify";
import { whenIdle } from "@/lib/client/when-idle";

// Seule la première mesure envoyée porte la source : les pages suivantes sont des navigations internes.
let referrerPending = true;

function externalReferrer() {
  if (!referrerPending) return undefined;
  referrerPending = false;
  if (!document.referrer) return undefined;
  return new URL(document.referrer).host === location.host ? undefined : document.referrer;
}

/**
 * Suivi d'audience maison (cf. specs/site/audience-tracking) : une mesure par page affichée, envoyée au repos
 * du navigateur par `sendBeacon` (sans cookie, sans attendre de réponse). Hors ligne, `sendBeacon` échoue sans
 * bruit : la mesure est simplement perdue. Les pages d'administration ne sont pas mesurées.
 */
export function PageViewTracker() {
  const path = useInternalPathname();
  const locale = useLocale();

  useEffect(() => {
    if (isExcludedPath(path)) return;
    return whenIdle(() => {
      navigator.sendBeacon("/api/stats/view", JSON.stringify({ path, locale, referrer: externalReferrer() }));
    });
  }, [path, locale]);

  return null;
}
