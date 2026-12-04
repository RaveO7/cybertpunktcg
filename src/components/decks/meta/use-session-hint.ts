import { useEffect } from "react";
import { useCollection } from "@/components/CollectionProvider";
import { SESSION_HINT_COOKIE } from "@/lib/session-cookie";

/**
 * Pages publiques des decks méta : la session n'est vérifiée d'elle-même que si elle est mémorisée sur
 * l'appareil. Cookie de session présent sans mémoire locale (stockage vidé, autre onglet) : vérification
 * demandée ; un vrai visiteur, sans cookie, n'envoie aucune requête.
 */
export function useSessionHint() {
  const { session, requireSession } = useCollection();
  useEffect(() => {
    if (session === "guest" && new RegExp(`(?:^|;\\s*)${SESSION_HINT_COOKIE}=`).test(document.cookie)) requireSession();
  }, [session, requireSession]);
}
