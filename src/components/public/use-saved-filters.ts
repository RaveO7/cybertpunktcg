import { useRef, useState } from "react";
import { useCollection } from "@/components/CollectionProvider";
import { api, isAbort } from "@/lib/client/api";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";
import type { DirectoryParams } from "./directory-params";

/**
 * Mémorise sur le compte les filtres choisis sur /tournois (remis par le serveur à la prochaine ouverture
 * de la page sans filtre dans l'URL). Seul le dernier envoi compte : le précédent est annulé.
 */
export function useSavedFilters(enabled: boolean) {
  const { session } = useCollection();
  const message = useApiErrorMessage();
  const [error, setError] = useState<string | null>(null);
  // Pas d'annulation en quittant la page : le dernier choix doit arriver au serveur.
  const pending = useRef<AbortController | null>(null);

  function save(filters: DirectoryParams) {
    if (!enabled || session !== "signed-in") return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setError(null);
    api("/api/tournaments/filters", { method: "PUT", body: { filters }, signal: controller.signal }).catch((reason: unknown) => {
      if (!isAbort(reason)) setError(message(reason));
    });
  }

  return { save, error };
}
