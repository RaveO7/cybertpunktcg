// Seules les fonctions utilisées du SDK : importé à la demande par sentry.ts, ce module laisse le bundler écarter
// le reste du SDK (enregistrement de session, retours utilisateurs, mesures de performance).
export { captureException, dedupeIntegration, init, linkedErrorsIntegration } from "@sentry/browser";
