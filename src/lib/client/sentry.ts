// Envoi à Sentry des erreurs du navigateur (cf. specs/site/error-tracking), en plus du suivi maison : piles
// lisibles grâce aux source maps envoyées au build. Le SDK n'est téléchargé qu'à la première erreur (aucun coût
// pour une page sans erreur), sans session, mesure de performance, enregistrement ni écouteur global : seules
// les erreurs que le suivi maison a retenues lui sont passées.

import { internalPath, matchRoute } from "@/i18n/match";
import { routePath } from "@/lib/audience/classify";

type Sentry = typeof import("./sentry-sdk");

/**
 * Page de l'erreur ramenée à sa route, comme une page vue (« /fr/classeur/<jeton> » → « /classeur/[token] ») :
 * aucun jeton de partage n'est envoyé à Sentry. Adresse inconnue : pas de page.
 */
export function sentryPage(pathname: string) {
  const matched = matchRoute(pathname);
  return matched ? routePath(internalPath(matched.route, matched.params)) : null;
}

let sentry: Promise<Sentry> | null = null;

function load(dsn: string) {
  sentry ??= import("./sentry-sdk").then((module) => {
    module.init({
      dsn,
      release: process.env.NEXT_PUBLIC_APP_VERSION,
      defaultIntegrations: false,
      integrations: [module.dedupeIntegration(), module.linkedErrorsIntegration()],
    });
    return module;
  });
  return sentry;
}

/** Sans clé Sentry (local, tests, avant configuration) : rien n'est chargé ni envoyé. */
export function sendToSentry(error: unknown, context: { pathname: string; serviceWorker: boolean }) {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return;
  load(dsn).then(
    (module) => {
      module.captureException(error, {
        tags: { serviceWorker: String(context.serviceWorker) },
        extra: { page: sentryPage(context.pathname) },
      });
    },
    // SDK non téléchargé (hors ligne, bloqueur) : l'erreur reste dans le suivi maison ; la signaler ici
    // relancerait ce même gestionnaire.
    () => undefined,
  );
}
