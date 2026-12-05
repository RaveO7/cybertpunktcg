import { existsSync, statSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import { requireLocalDatabase } from "./tests/e2e/setup/local-db";

// Avant tout démarrage du serveur : jamais de test contre une autre base que le SQLite local.
const databaseUrl = requireLocalDatabase();

// Liste de souhaits affichée (non publiée en production) pour tester ses écrans et les notifications.
// Posée ici pour que les tests (workers) sachent aussi qu'elle est affichée.
process.env.NEXT_PUBLIC_WISHLIST_ENABLED ??= "1";

// Port propre à chaque copie de travail : dans un worktree git (.git est un fichier), un port dérivé du dossier,
// pour ne jamais réutiliser le serveur de test d'une autre copie (reuseExistingServer) et tester le mauvais code.
const PORT = Number(process.env.E2E_PORT) || (existsSync(".git") && statSync(".git").isFile() ? worktreePort(process.cwd()) : 3100);

function worktreePort(dir: string) {
  let hash = 0;
  for (const char of dir.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return 3101 + (hash % 800);
}
const baseURL = `http://localhost:${PORT}`;

/**
 * Tests e2e sur téléphones émulés (iPhone en WebKit, Pixel en Chromium) et sur ordinateurs émulés
 * (Chrome et Safari desktop : souris, sans écran tactile, mise en page large). Le serveur de test a son propre
 * port et son propre dossier de build : il tourne à côté du `next dev` habituel (port 3000).
 */
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./tests/e2e/setup/global-setup.ts",
  globalTeardown: "./tests/e2e/setup/global-teardown.ts",
  // Une seule base SQLite et un serveur qui compile à la demande : exécution en série, sans relance.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL,
    // Téléphone en thème clair, application en thème sombre : le cas des barres du navigateur.
    colorScheme: "light",
    // Le cache hors-ligne ne doit pas servir une version périmée de l'application.
    serviceWorkers: "block",
    locale: "fr-FR",
    trace: "retain-on-failure",
    navigationTimeout: 60_000,
  },
  projects: [
    { name: "iphone", use: { ...devices["iPhone 15"] } },
    { name: "pixel", use: { ...devices["Pixel 7"] } },
    { name: "desktop-chrome", use: { ...devices["Desktop Chrome"] } },
    { name: "desktop-safari", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: `npx next dev --port ${PORT}`,
    url: `${baseURL}/fr`,
    reuseExistingServer: true,
    timeout: 180_000,
    env: {
      DATABASE_URL: databaseUrl,
      NEXT_DIST_DIR: ".next-e2e",
      // Compteurs du limiteur rangés par IP (x-forwarded-for propre au run), jamais sous « local ».
      TRUST_PROXY: "1",
      APP_URL: baseURL,
      // Navigateurs émulés : aucune page vue du suivi d'audience écrite dans la base locale.
      AUDIENCE_TRACKING: "off",
      // Clé publique VAPID de test (sans clé privée : rien n'est envoyé) pour afficher l'option des notifications.
      NEXT_PUBLIC_WISHLIST_ENABLED: process.env.NEXT_PUBLIC_WISHLIST_ENABLED,
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: "BPheSkC2TmA5sZbC_36IlVcYng93DYf4XST-8X2a_tS4WtSNR46Sx0IcKBZDiaxF2y_SiDX8rSwNDv1wVReJ5NA",
    },
  },
});
