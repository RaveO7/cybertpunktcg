// Serveur de test e2e : port et environnement partagés par playwright.config.ts et par scripts/verify.mjs (qui
// compile le build du mode train avant de lancer Playwright, avec exactement le même environnement).
import { existsSync, statSync } from "node:fs";

/** Dossier du build de production des e2e (mode train), à part de `.next` et du `next dev` des e2e (`.next-e2e`). */
export const DOSSIER_BUILD_TRAIN = ".next-e2e-prod";

/**
 * Port propre à chaque copie de travail : dans un worktree git (.git est un fichier), un port dérivé du dossier,
 * pour ne jamais réutiliser le serveur de test d'une autre copie (reuseExistingServer) et tester le mauvais code.
 */
export function portE2e(dossier = process.cwd()) {
  if (Number(process.env.E2E_PORT)) return Number(process.env.E2E_PORT);
  if (!(existsSync(".git") && statSync(".git").isFile())) return 3100;
  let hash = 0;
  for (const char of dossier.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return 3101 + (hash % 800);
}

/**
 * Mode train (e2e en parallèle) : une connexion SQLite attend jusqu'à 20 s qu'une écriture voisine libère la base
 * (Prisma traduit socket_timeout en busy_timeout) au lieu d'échouer sur « database is locked ».
 */
export function urlAvecAttente(databaseUrl) {
  if (databaseUrl.includes("socket_timeout=")) return databaseUrl;
  return `${databaseUrl}${databaseUrl.includes("?") ? "&" : "?"}socket_timeout=20`;
}

/** Environnement du serveur de test ; `train` : build de production (servi par `next start`). */
export function envServeur({ databaseUrl, baseURL, train }) {
  return {
    DATABASE_URL: train ? urlAvecAttente(databaseUrl) : databaseUrl,
    NEXT_DIST_DIR: train ? DOSSIER_BUILD_TRAIN : ".next-e2e",
    // Build des e2e : génération des pages sur 6 processus (tous les cœurs épuisent la mémoire, cf. next.config.ts).
    ...(train ? { NEXT_BUILD_CPUS: process.env.NEXT_BUILD_CPUS ?? "6" } : {}),
    // Le typecheck complet est une étape à part de la vérification : pas de second dans le build.
    ...(train ? { NEXT_SKIP_BUILD_TYPECHECK: "1" } : {}),
    // Compteurs du limiteur rangés par IP (x-forwarded-for propre au run), jamais sous « local ».
    TRUST_PROXY: "1",
    APP_URL: baseURL,
    // Navigateurs émulés : aucune page vue du suivi d'audience écrite dans la base locale.
    AUDIENCE_TRACKING: "off",
    // Liste de souhaits affichée (non publiée en production) pour tester ses écrans et les notifications.
    NEXT_PUBLIC_WISHLIST_ENABLED: "1",
    // Clé publique VAPID de test (sans clé privée : rien n'est envoyé) pour afficher l'option des notifications.
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: "BPheSkC2TmA5sZbC_36IlVcYng93DYf4XST-8X2a_tS4WtSNR46Sx0IcKBZDiaxF2y_SiDX8rSwNDv1wVReJ5NA",
  };
}
