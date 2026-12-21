"use client";

import { useEffect } from "react";
import { useInternalPathname } from "@/i18n/useInternalPathname";
import { isExcludedPath } from "@/lib/audience/classify";
import { classifyClick, horizontalShare, isRageClick, MAX_CLICKS_PER_PAGE, type ClickPoint } from "@/lib/audience/clicks";

type Sample = ReturnType<typeof classifyClick> & { x: number; y: number; rage: boolean };

// Assez pour reconnaître un troisième clic rapproché.
const RECENT_KEPT = 5;

/**
 * Position verticale dans le contenu déroulé en entier, ou null pour un élément toujours à l'écran (barre de
 * navigation du bas, élément fixe, fenêtre) : il n'a pas de place dans la page déroulée. L'application fait défiler sa zone
 * principale, pas la page : le défilement des conteneurs s'ajoute à la position dans la page, ce qui donne la
 * place où l'aperçu de l'administration (page affichée sur toute sa hauteur) dessine le clic.
 */
function contentY(element: Element, pageY: number) {
  let offset = 0;
  for (let node: Element | null = element; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    if (getComputedStyle(node).position === "fixed") return null;
    if (node !== element) offset += node.scrollTop;
  }
  // Barre posée sous la zone qui défile (navigation du bas sur téléphone) : toujours à l'écran, comme un élément fixe.
  const main = document.querySelector("main");
  if (main && !main.contains(element) && element.getBoundingClientRect().top >= main.getBoundingClientRect().bottom) return null;
  return Math.max(0, Math.round(pageY + offset));
}

/**
 * Carte des clics maison (cf. specs/site/click-map) : position des clics de la page, sans texte ni visiteur,
 * gardée en mémoire puis envoyée en un lot par `sendBeacon` quand la page est quittée, cachée ou remplacée.
 * Un seul écouteur passif : aucun coût d'affichage. Les pages d'administration ne sont pas mesurées.
 */
export function ClickTracker() {
  const path = useInternalPathname();

  useEffect(() => {
    if (isExcludedPath(path)) return;
    let pending: Sample[] = [];
    let total = 0;
    const recent: ClickPoint[] = [];

    const flush = () => {
      if (!pending.length) return;
      navigator.sendBeacon("/api/stats/clicks", JSON.stringify({ path, viewport: window.innerWidth, clicks: pending }));
      pending = [];
    };
    const onClick = (event: MouseEvent) => {
      // Clic au clavier (Entrée sur un bouton) : sans position.
      if (event.detail === 0 || total >= MAX_CLICKS_PER_PAGE || !(event.target instanceof Element)) return;
      const y = contentY(event.target, event.pageY);
      if (y === null) return;
      const point = { time: event.timeStamp, x: event.pageX, y: event.pageY };
      const rage = isRageClick(recent, point);
      recent.push(point);
      if (recent.length > RECENT_KEPT) recent.shift();
      total += 1;
      pending.push({
        ...classifyClick(event.target),
        x: horizontalShare(event.pageX, document.documentElement.scrollWidth),
        y,
        rage,
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };

    document.addEventListener("click", onClick, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      flush();
      document.removeEventListener("click", onClick, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
    };
  }, [path]);

  return null;
}
