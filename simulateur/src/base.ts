// Lecture de la base de production du jeu (cartes, decks méta, decks et collections des joueurs), seule source de
// données du simulateur. Adresse : SIM_DATABASE_URL dans simulateur/.env. Chaque requête tourne dans une
// transaction READ ONLY : le simulateur ne peut rien écrire, même par erreur.
import { existsSync } from "node:fs";
import path from "node:path";
import { Pool, type QueryResultRow } from "pg";

const ENV_FILE = path.join(__dirname, "..", ".env");

let pool: Pool | null = null;

function adresse(): string {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const url = process.env.SIM_DATABASE_URL;
  if (!url?.startsWith("postgres")) throw new Error(`SIM_DATABASE_URL (postgresql://…, base de production en lecture) absente de ${ENV_FILE}`);
  // sslmode de l'adresse remplacerait l'option ssl ci-dessous : le chiffrement est réglé ici.
  const u = new URL(url);
  u.searchParams.delete("sslmode");
  return u.toString();
}

/** Requête en lecture seule ; les tables Prisma gardent leur casse (« "Card" », « "cardType" »). */
export async function lire<T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  // Certificat du pooler hébergé non vérifié (chaîne propre à l'hébergeur), connexion chiffrée quand même.
  pool ??= new Pool({ connectionString: adresse(), ssl: { rejectUnauthorized: false }, max: 2 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const r = await client.query<T>(sql, params);
    await client.query("COMMIT");
    return r.rows;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function fermerBase() {
  await pool?.end();
  pool = null;
}
