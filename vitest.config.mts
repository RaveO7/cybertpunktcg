import os from "node:os";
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
          // Puis copie jetable de la base pour chaque fichier : aucun partage, donc exécution parallèle.
          setupFiles: ["tests/setup/local-db-only.ts", "tests/setup/db-copy-per-file.ts"],
          fileParallelism: true,
          // SQLite occupe un fil du moteur Prisma par écriture en attente. Par défaut un fil par cœur : sur 4 cœurs
          // (CI), 4 écritures en attente bloquaient la transaction en cours jusqu'au délai (P1008).
          env: { TOKIO_WORKER_THREADS: "8" },
          pool: "forks",
          // Moitié des cœurs (les tests sont lourds en CPU et en E/S), plafonnée pour ne pas affamer la machine.
          maxWorkers: Math.min(8, Math.max(2, Math.floor(os.availableParallelism() / 2))),
          // maxWorkers propre au projet : Vitest exige alors un groupe distinct (lancé après « unit »).
          sequence: { groupOrder: 1 },
          // Le test des pages personnage (seo) approche déjà 60 s à vide : sous charge il dépasse.
          testTimeout: 180_000,
          hookTimeout: 180_000,
        },
      },
    ],
  },
});
