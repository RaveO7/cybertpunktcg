/**
 * Chaque fichier de test `db` travaille sur sa propre copie de la base SQLite : les fichiers peuvent
 * ainsi s'exécuter en parallèle sans se marcher dessus, et la vraie base n'est jamais ouverte en écriture.
 *
 * Exécuté (après local-db-only.ts) dans le worker, avant l'import du fichier de test donc avant
 * tout import de src/lib/prisma : DATABASE_URL pointe déjà vers la copie quand le client est créé.
 * Les tests qui font `openDatabaseCopy` copient simplement cette copie.
 */
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";
import { sqliteFile } from "../helpers/sqlite";

const tmpDir = mkdtempSync(path.join(os.tmpdir(), "cptcg-db-"));
const dbFile = path.join(tmpDir, "test.db");
copyFileSync(sqliteFile(process.env.DATABASE_URL ?? ""), dbFile);
process.env.DATABASE_URL = `file:${dbFile.replace(/\\/g, "/")}`;

afterAll(async () => {
  // Fermer le client s'il a été créé, sinon Windows garde le fichier verrouillé.
  const client = (globalThis as { prisma?: { $disconnect(): Promise<void> } }).prisma;
  await client?.$disconnect();
  try {
    rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // Verrou Windows résiduel : le dossier est dans le répertoire temporaire, il sera purgé plus tard.
  }
});
