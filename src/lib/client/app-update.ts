"use client";

import { useEffect } from "react";
import { z } from "zod";
import { OFFLINE_SHELL_CACHE } from "@/lib/offline";

/** Version gravée dans ce JS au build (next.config.ts). */
const BUNDLE_VERSION = process.env.NEXT_PUBLIC_APP_VERSION;
const versionSchema = z.object({ version: z.string() });
/** Version pour laquelle on a déjà rechargé dans cet onglet : évite une boucle si le cache résiste. */
const RELOADED_FOR_KEY = "cptcg-reloaded-for";

/**
 * Faut-il recharger ? Seulement si le serveur annonce une autre version que celle du JS, et qu'on n'a
 * pas déjà rechargé pour elle (un second rechargement ne ferait pas mieux que le premier).
 */
export function needsReload(bundle: string | undefined, online: string, alreadyReloadedFor: string | null) {
  return bundle !== undefined && online !== bundle && online !== alreadyReloadedFor;
}

function readReloadedFor() {
  try {
    return sessionStorage.getItem(RELOADED_FOR_KEY);
  } catch {
    // Stockage bloqué (navigation privée) : sans repère, on recharge au plus une fois par vérification.
    return null;
  }
}

function rememberReloadFor(version: string) {
  try {
    sessionStorage.setItem(RELOADED_FOR_KEY, version);
  } catch {
    // Même cas que readReloadedFor : sans risque, le rechargement a lieu quand même.
  }
}

async function checkForUpdate() {
  const response = await fetch("/api/version", { cache: "no-store" });
  if (!response.ok) return;
  const { version } = versionSchema.parse(await response.json());
  if (!needsReload(BUNDLE_VERSION, version, readReloadedFor())) return;
  rememberReloadFor(version);
  // Le service worker sert la copie de cette page sans attendre le serveur (public/sw.js, SHELL_PAGES) :
  // on l'oublie pour que le rechargement attende la nouvelle version.
  if ("caches" in window) {
    const cache = await caches.open(OFFLINE_SHELL_CACHE);
    await cache.delete(location.origin + location.pathname);
  }
  location.reload();
}

/**
 * App installée : le service worker affiche aussitôt la copie gardée des écrans principaux, et l'app
 * reste ouverte en arrière-plan des jours entiers. Sans ce contrôle, elle garde une ancienne version
 * alors que le site est à jour. Vérifié au lancement et à chaque retour dans l'app.
 */
export function useAppUpdate() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    const check = () => {
      // Hors ligne ou serveur injoignable : la version en place reste, on réessaiera au prochain retour.
      checkForUpdate().catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    check();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
}
