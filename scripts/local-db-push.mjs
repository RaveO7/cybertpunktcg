// Avant `npm run dev` : aligne la base SQLite locale sur prisma/schema.prisma (tables ajoutées par une
// branche fusionnée). Ne touche jamais une base distante : sans DATABASE_URL en « file: », rien n'est fait.
// Un changement destructeur n'est pas forcé (pas de --accept-data-loss) : la commande échoue et le dit.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");

if (!(process.env.DATABASE_URL ?? "").startsWith("file:")) {
  console.info("Base non locale : db push ignoré.");
  process.exit(0);
}

const result = spawnSync("node", ["scripts/prisma.mjs", "db", "push", "--skip-generate"], { stdio: "inherit", shell: true });
process.exit(result.status ?? 1);
