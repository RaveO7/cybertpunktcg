import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import { formatRoute } from "@/i18n/match";

/**
 * Partage Android arrivé jusqu'au serveur : le service worker, qui le reçoit d'habitude (public/sw.js), n'était pas
 * encore installé. Rien n'est lu ni gardé : l'Évaluation demande de partager de nouveau, service worker en place.
 */
export function POST(request: Request) {
  const lang = new URL(request.url).searchParams.get("lang");
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  return new Response(null, { status: 303, headers: { location: `${formatRoute("/parametres/evaluation", locale)}?photos=1` } });
}
