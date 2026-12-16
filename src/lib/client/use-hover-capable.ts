import { useSyncExternalStore } from "react";

// Appareil qui survole (souris) : les effets au survol n'existent pas sur écran tactile.
const HOVER_QUERY = "(hover: hover)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(HOVER_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getSnapshot() {
  return window.matchMedia(HOVER_QUERY).matches;
}

// Rendu serveur et hydratation sans effet de survol : ajouté juste après sur un appareil à souris.
function getServerSnapshot() {
  return false;
}

export function useHoverCapable() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
