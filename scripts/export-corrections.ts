// Cartes corrigées sur la page Évaluation (table CardCorrection), en lecture seule : morceaux de photo copiés dans
// data/corrections/<id>.jpg, réponses dans data/corrections/corrections.json, et erreurs les plus fréquentes affichées.
// À relire avant tout entraînement : une correction peut être fausse.
// Usage, depuis la racine du projet : npx tsx scripts/export-corrections.ts
//   (PROD_DATABASE_URL dans .env.local, comme scripts/backup-prod.ts)
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { postgresModule, prodUrl } from "./prod-database";

const FOLDER = path.join("data", "corrections");
const PAGE = 200;

async function main() {
  const { PrismaClient: Client } = postgresModule();
  const prisma = new Client({ datasourceUrl: prodUrl() });
  try {
    const printings = new Map(
      (await prisma.printing.findMany({ include: { card: { select: { name: true } } } })).map((printing) => [printing.id, printing]),
    );
    const describe = (id: string | null) => {
      if (id === null) return null;
      const printing = printings.get(id);
      if (!printing) return { id, label: `${id} (absente du catalogue)`, image: null };
      return {
        id,
        label: `${printing.card.name} #${printing.collectorNumber} ${printing.language}`,
        image: printing.imagePath?.split("/").pop() ?? null,
      };
    };

    // Dossier refait à chaque export : une correction supprimée en base n'y reste pas.
    rmSync(FOLDER, { recursive: true, force: true });
    mkdirSync(FOLDER, { recursive: true });
    const entries = [];
    const mistakes = new Map<string, number>();
    for (let skip = 0; ; skip += PAGE) {
      const rows = await prisma.cardCorrection.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }], skip, take: PAGE });
      for (const { id, createdAt, foundPrintingId, correctPrintingId, crop } of rows) {
        // « : » interdit dans un nom de fichier Windows.
        const file = `${id.replace(":", "_")}.jpg`;
        writeFileSync(path.join(FOLDER, file), crop);
        const found = describe(foundPrintingId);
        const correct = describe(correctPrintingId);
        entries.push({ file, createdAt, found, correct });
        if (foundPrintingId === correctPrintingId) continue;
        const mistake = `${found?.label ?? "(ratée)"} → ${correct?.label}`;
        mistakes.set(mistake, (mistakes.get(mistake) ?? 0) + 1);
      }
      if (rows.length < PAGE) break;
    }
    writeFileSync(path.join(FOLDER, "corrections.json"), JSON.stringify(entries, null, 2));
    console.log(`${entries.length} correction(s) dans ${FOLDER}`);
    for (const [mistake, count] of [...mistakes].sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(`${count} × ${mistake}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
