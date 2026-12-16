import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const alias = { "@": fileURLToPath(new URL("./src", import.meta.url)) };

// next-intl importe « next/navigation » sans extension : traité par Vite plutôt que par Node.
const server = { deps: { inline: ["next-intl"] } };

export default defineConfig({
  resolve: { alias },
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.ts"],
          server,
          // 5 s par défaut : dépassé dès que d'autres sessions chargent la machine (simulations, builds).
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
      {
        resolve: { alias },
        test: {
          name: "db",
          environment: "node",
          include: ["tests/db/**/*.test.ts"],
          server,
          // Refuse toute base qui n'est pas un fichier SQLite local (cf. CLAUDE.md).
          setupFiles: ["tests/setup/local-db-only.ts"],
          // Une seule base SQLite partagée : les fichiers s'exécutent l'un après l'autre.
          fileParallelism: false,
          // Le test des pages personnage (seo) approche déjà 60 s à vide : sous charge il dépasse.
          testTimeout: 180_000,
          hookTimeout: 180_000,
        },
      },
    ],
  },
});
