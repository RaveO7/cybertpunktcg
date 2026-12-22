import { defineConfig, devices } from "@playwright/test";
import { requireLocalDatabase } from "./tests/e2e/setup/local-db";
import { appareilsDepuisEnv } from "./scripts/appareils-e2e.mjs";
import { envServeur, portE2e, urlAvecAttente } from "./tests/e2e/setup/serveur.mjs";

// Avant tout démarrage du serveur : jamais de test contre une autre base que le SQLite local.
const databaseUrl = requireLocalDatabase();

// Liste de souhaits affichée (non publiée en production) pour tester ses écrans et les notifications.
// Posée ici pour que les tests (workers) sachent aussi qu'elle est affichée.
process.env.NEXT_PUBLIC_WISHLIST_ENABLED ??= "1";

const PORT = portE2e();
const baseURL = `http://localhost:${PORT}`;

// Mode train (scripts/verify.mjs --e2e) : build de production déjà compilé par verify, plusieurs navigateurs
// en parallèle, une relance par test (un test qui ne passe qu'à la relance est noté instable). Sinon (captures,
// essais à la main) : `next dev`, un navigateur, aucune relance.
const TRAIN = process.env.E2E_MODE === "train";
const WORKERS = Number(process.env.E2E_WORKERS) || 4;
// Fixtures des tests (workers) : même attente du verrou SQLite que le serveur.
if (TRAIN) process.env.DATABASE_URL = urlAvecAttente(databaseUrl);

const TOUS = [
  ["iphone", devices["iPhone 15"]],
  ["pixel", devices["Pixel 7"]],
  ["desktop-chrome", devices["Desktop Chrome"]],
  ["desktop-safari", devices["Desktop Safari"]],
] as const;
// Mode train : seuls les appareils demandés par verify (E2E_APPAREILS) sont déclarés, sinon un projet « -serie »
// tirerait les autres par ses dépendances. Hors train, les quatre restent disponibles pour --project.
const ACTIFS = appareilsDepuisEnv(TRAIN ? process.env.E2E_APPAREILS : undefined);
const APPAREILS = TOUS.filter(([name]) => ACTIFS.includes(name));
// Tests qui touchent un état partagé (catalogue, réglages globaux) : étiquette @serie, exécutés en mode train
// après tous les autres, un seul à la fois (projets « -serie » enchaînés l'un après l'autre).
const SERIE = /@serie/;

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
  workers: TRAIN ? WORKERS : 1,
  fullyParallel: false,
  retries: TRAIN ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // Mode train : rapport JSON lu par verify (échecs, tests instables) ; chemin fixé par PLAYWRIGHT_JSON_OUTPUT_FILE.
  reporter: TRAIN
    ? [["list"], ["json"], ["./tests/e2e/setup/progression.mjs"], ["./tests/e2e/setup/reprise.mjs"]]
    : [["list"], ["./tests/e2e/setup/progression.mjs"]],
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
  projects: TRAIN
    ? [
        ...APPAREILS.map(([name, device]) => ({ name, use: { ...device }, grepInvert: SERIE })),
        ...APPAREILS.map(([name, device], index) => ({
          name: `${name}-serie`,
          use: { ...device },
          grep: SERIE,
          workers: 1,
          dependencies: index === 0 ? APPAREILS.map(([parallele]) => parallele) : [`${APPAREILS[index - 1][0]}-serie`],
        })),
      ]
    : APPAREILS.map(([name, device]) => ({ name, use: { ...device } })),
  webServer: {
    command: TRAIN ? `npx next start --port ${PORT}` : `npx next dev --port ${PORT}`,
    url: `${baseURL}/fr`,
    reuseExistingServer: !TRAIN,
    timeout: 180_000,
    env: envServeur({ databaseUrl, baseURL, train: TRAIN }),
  },
});
