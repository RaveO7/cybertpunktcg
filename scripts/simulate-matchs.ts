// Simulateur de parties Cyberpunk TCG : l'IA joue contre elle-même pour mesurer les matchups, les mains
// de départ, l'impact des cartes et les meilleures lignes de jeu d'un deck.
// Usage (depuis la racine) :
//   npx tsx scripts/simulate-matchs.ts demo [--seed 1] [--vs <archétype>]   une partie commentée
//   npx tsx scripts/simulate-matchs.ts apprendre [--gens 30]              auto-apprentissage des poids de l'IA
//   npx tsx scripts/simulate-matchs.ts etude [--out <dossier>]            étude complète du deck du joueur
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { learnWeights, headToHead } from "./simulateur/apprentissage";
import { closeDb, loadDefs, loadMetaDecks, representatives, USER_DECK } from "./simulateur/decks";
import { mulberry32 } from "./simulateur/engine";
import { DEFAULT_WEIGHTS, type Weights } from "./simulateur/ia";
import { playGame } from "./simulateur/match";
import { Pool } from "./simulateur/pool";

const WEIGHTS_FILE = path.join(__dirname, "simulateur", "poids-appris.json");

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    seed: { type: "string", default: "1" },
    vs: { type: "string" },
    gens: { type: "string", default: "30" },
    out: { type: "string" },
  },
});

export function learnedWeights(): Weights {
  if (!existsSync(WEIGHTS_FILE)) return DEFAULT_WEIGHTS;
  return (JSON.parse(readFileSync(WEIGHTS_FILE, "utf8")) as { weights: Weights }).weights;
}

async function main() {
  const defsList = await loadDefs();
  const defs = new Map(defsList.map((d) => [d.code, d]));
  const metas = representatives(await loadMetaDecks());
  const command = positionals[0] ?? "demo";
  if (command === "demo") {
    const rival = metas.find((m) => !values.vs || m.name.toLowerCase().includes(values.vs.toLowerCase())) ?? metas[0];
    const w = learnedWeights();
    const rec = playGame(defs, [USER_DECK, rival], Number(values.seed), [{ weights: w }, { weights: w }], { log: true });
    console.log(rec.log?.join("\n"));
    console.log(`Vainqueur : J${rec.winner} (J0 = ${USER_DECK.name}, J1 = ${rival.name}), ${rec.turns} tours`);
    return;
  }
  const pool = new Pool(defsList);
  try {
    if (command === "apprendre") {
      const decks = [USER_DECK, ...metas];
      const rng = mulberry32(Number(values.seed));
      const started = Date.now();
      const { weights, history } = await learnWeights(pool, decks, {
        generations: Number(values.gens),
        lambda: 6,
        pairs: 250,
        rng,
        onGen: (g) =>
          console.log(
            `génération ${g.gen} : meilleure variante ${(g.candidateWinRate * 100).toFixed(1)} %` +
              (g.validated !== null ? `, revalidée ${(g.validated * 100).toFixed(1)} %` : "") +
              (g.accepted ? " → adoptée" : "") +
              ` (${Math.round((Date.now() - started) / 1000)} s)`,
          ),
      });
      // Preuve de l'apprentissage : poids appris contre poids de départ, sur des parties neuves.
      const final = await headToHead(pool, decks, weights, DEFAULT_WEIGHTS, 1000, 9_000_000, mulberry32(7));
      console.log(`Poids appris contre poids de départ : ${(final * 100).toFixed(1)} % de victoires sur 2000 parties`);
      writeFileSync(WEIGHTS_FILE, JSON.stringify({ weights, history, finalVsDefault: final, date: new Date().toISOString() }, null, 1));
      return;
    }
    if (command === "etude") {
      const out = values.out ?? path.join("docs", "simulations");
      mkdirSync(out, { recursive: true });
      const { runStudy } = await import("./simulateur/etude");
      await runStudy(pool, defs, USER_DECK, metas, learnedWeights(), out);
      return;
    }
    throw new Error(`Commande inconnue : ${command}`);
  } finally {
    await pool.close();
  }
}

void main().finally(closeDb);
