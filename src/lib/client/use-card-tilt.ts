import { useEffect, useRef, type PointerEvent } from "react";

/** Inclinaison maximale (degrés) : bord haut/bas → rotateX, bord gauche/droit → rotateY. */
const MAX_TILT_X = 6;
const MAX_TILT_Y = 8;

type TiltState = { element?: HTMLElement; bounds?: DOMRect; x: number; y: number; frame?: number };

/** Position du pointeur dans la boîte, ramenée entre -1 et 1. */
export function tiltRatio(position: number, start: number, size: number) {
  return Math.max(-1, Math.min(1, ((position - start) / size) * 2 - 1));
}

/**
 * Carte qui s'incline vers la souris (classe `.card-tilt` sur l'élément à incliner, dans l'élément qui reçoit
 * ces gestionnaires) : variables `--tilt-x` / `--tilt-y`, une écriture par image. Souris seulement : au doigt,
 * l'inclinaison resterait figée après le tap ; rien non plus si l'utilisateur réduit les animations.
 */
export function useCardTilt<T extends HTMLElement>() {
  const state = useRef<TiltState>({ x: 0, y: 0 });

  useEffect(() => {
    const current = state.current;
    return () => {
      if (current.frame !== undefined) cancelAnimationFrame(current.frame);
    };
  }, []);

  function reset() {
    const current = state.current;
    if (current.frame !== undefined) cancelAnimationFrame(current.frame);
    current.element?.style.setProperty("--tilt-x", "0deg");
    current.element?.style.setProperty("--tilt-y", "0deg");
    current.element = undefined;
    current.bounds = undefined;
    current.frame = undefined;
  }

  return {
    onPointerMove(event: PointerEvent<T>) {
      if (event.pointerType !== "mouse") return;
      const current = state.current;
      // Mesure au premier mouvement plutôt qu'à l'entrée : une souris déjà posée sur la carte avant
      // l'hydratation ne déclenche jamais pointerenter.
      if (current.element !== event.currentTarget) {
        if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        current.element = event.currentTarget;
        current.bounds = event.currentTarget.getBoundingClientRect();
      }
      const bounds = current.bounds;
      if (!bounds) return;
      current.x = tiltRatio(event.clientX, bounds.left, bounds.width);
      current.y = tiltRatio(event.clientY, bounds.top, bounds.height);
      current.frame ??= requestAnimationFrame(() => {
        current.element?.style.setProperty("--tilt-x", `${-MAX_TILT_X * current.y}deg`);
        current.element?.style.setProperty("--tilt-y", `${MAX_TILT_Y * current.x}deg`);
        current.frame = undefined;
      });
    },
    onPointerLeave: reset,
    onPointerCancel: reset,
  };
}
