"use client";

import { useSelectedLayoutSegments } from "next/navigation";
import { useLocale } from "next-intl";
import { displayedPath } from "@/i18n/match";

/**
 * URL de la page dans sa langue (« /es/cartas/x »), identique au rendu serveur et dans le navigateur.
 * `usePathname` de Next renvoie au rendu serveur le chemin réécrit par le proxy (« /es/cartes/x ») :
 * les segments de route, eux, sont les mêmes des deux côtés. À appeler sous la mise en page [locale].
 */
export function useDisplayedPathname(): string {
  const segments = useSelectedLayoutSegments();
  const locale = useLocale();
  // Page introuvable (segment « /_not-found ») : pas de chemin de page, retour à l'accueil.
  if (segments.some((segment) => segment.startsWith("/"))) return displayedPath("/", locale);
  return displayedPath(`/${segments.join("/")}`, locale);
}
