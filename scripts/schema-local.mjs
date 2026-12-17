// Copie de travail prête : la base SQLite locale et le client Prisma suivent le schéma du code vérifié. L'empreinte
// du schéma appliqué est notée dans data/.schema-applique ; une base distante n'est jamais touchée.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const SCHEMA = "prisma/schema.prisma";
const NOTE = "data/.schema-applique";

/** Faut-il appliquer le schéma ? Seulement sur une base SQLite locale dont l'empreinte notée diffère. */
export function doitAligner({ empreinteSchema, empreinteAppliquee, databaseUrl }) {
  return databaseUrl.startsWith("file:") && empreinteSchema !== empreinteAppliquee;
}

export function alignerSchemaLocal(journal = console.log) {
  if (!existsSync(SCHEMA)) return;
  if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");
  const empreinteSchema = createHash("sha256").update(readFileSync(SCHEMA)).digest("hex");
  const empreinteAppliquee = existsSync(NOTE) ? readFileSync(NOTE, "utf8").trim() : "";
  if (!doitAligner({ empreinteSchema, empreinteAppliquee, databaseUrl: process.env.DATABASE_URL ?? "" })) return;
  journal("↻ schéma Prisma changé : base SQLite locale et client mis à jour (prisma db push)");
  const resultat = spawnSync("node", ["scripts/prisma.mjs", "db", "push"], { encoding: "utf8", shell: false });
  if (resultat.status !== 0) {
    throw new Error(`prisma db push a échoué (serveur de dev à arrêter ?) :\n${`${resultat.stdout}${resultat.stderr}`.trim().slice(-2000)}`);
  }
  writeFileSync(NOTE, empreinteSchema);
}

/**
 * Base locale en WAL (réglage gardé dans le fichier) : les e2e en parallèle lisent pendant qu'un test écrit,
 * au lieu de se bloquer sur le verrou de toute la base. Base distante : jamais touchée.
 */
export async function passerEnWal() {
  if (!process.env.DATABASE_URL?.startsWith("file:")) return;
  const { PrismaClient } = createRequire(import.meta.url)("@prisma/client");
  const client = new PrismaClient();
  try {
    await client.$queryRawUnsafe("PRAGMA journal_mode=WAL");
  } finally {
    await client.$disconnect();
  }
}
