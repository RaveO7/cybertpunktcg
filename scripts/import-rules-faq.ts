// Met à jour la FAQ officielle des cartes (src/lib/rules-faq/card-faq.json) depuis l'API qui alimente
// cyberpunktcg.com/rules-faq. À relancer quand la FAQ officielle change, puis commiter le fichier.
//   npx tsx scripts/import-rules-faq.ts

import { writeFile } from "node:fs/promises";
import path from "node:path";
import { cardFaqFile, FAQ_API_URL, faqResponseSchema } from "../src/lib/rules-faq/source";

const OUTPUT = path.join(process.cwd(), "src", "lib", "rules-faq", "card-faq.json");

async function main() {
  const response = await fetch(FAQ_API_URL, {
    headers: { accept: "application/json", "user-agent": "cybertpunktcg-import/0.1" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`FAQ officielle : HTTP ${response.status}`);
  const file = cardFaqFile(faqResponseSchema.parse(await response.json()));
  await writeFile(OUTPUT, `${JSON.stringify(file, null, 2)}\n`, "utf8");
  const questions = Object.values(file.cards).reduce((sum, list) => sum + list.length, 0);
  console.log(
    `${questions} questions pour ${Object.keys(file.cards).length} cartes, ${file.game.length} questions générales (mise à jour officielle : ${file.updatedAt}).`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
