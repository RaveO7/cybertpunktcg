// Import des tournois officiels dans la base SQLite locale (même code que le cron de production).
// Usage : npx tsx --env-file=.env scripts/import-official-events.ts

import { requireLocalDatabase } from "./sql-dump";

async function main() {
  requireLocalDatabase();
  const [{ prisma }, { importOfficialEvents }, { APP_USER_AGENT }] = await Promise.all([
    import("../src/lib/prisma"),
    import("../src/lib/official-events/import"),
    import("../src/lib/app-user-agent"),
  ]);
  try {
    const started = Date.now();
    const result = await importOfficialEvents(prisma, { fetch, userAgent: APP_USER_AGENT });
    console.log(JSON.stringify({ ...result, seconds: Math.round((Date.now() - started) / 1000) }));
    if (result.status === "failed") process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
