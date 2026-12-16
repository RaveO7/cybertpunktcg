// Simulateur de parties Cyberpunk TCG : l'IA joue contre elle-même pour mesurer les matchups, les mains
// de départ, l'impact des cartes et les meilleures lignes de jeu d'un deck.
// Usage (depuis la racine) :
//   npx tsx scripts/simulate-matchs.ts demo [--seed 1] [--vs <archétype>]   une partie commentée
//   npx tsx scripts/simulate-matchs.ts apprendre [--gens 30]              auto-apprentissage des poids de l'IA
//   npx tsx scripts/simulate-matchs.ts etude [--out <dossier>]            étude complète du deck du joueur
//   npx tsx scripts/simulate-matchs.ts guide --deck "<nom>" [--out <dossier>] [--echelle 0.1] [--collection <e-mail ou id>]
//       guide complet d'un deck (production en lecture seule, sinon archétype méta) pour le tableau de bord ;
//       --collection : optimisation et side limités aux cartes que ce joueur possède (production, lecture seule)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { learnWeights, headToHead } from "./simulateur/apprentissage";
import { closeDb, loadDefs, loadMetaDecks, representatives, USER_DECK } from "./simulateur/decks";
import { mulberry32, type DeckList } from "./simulateur/engine";
import { lireApprentissage, runGuide } from "./simulateur/guide";
import { chargerCollection, chargerDeck } from "./simulateur/guide/charger-deck";
import { SANS_PLAFOND, type Plafond } from "./simulateur/etude";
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
    deck: { type: "string" },
    echelle: { type: "string", default: "1" },
    collection: { type: "string" },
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
  let guideDeck: { deck: DeckList; source: string; plafond: Plafond } | null = null;
  if (command === "guide") {
    if (!values.deck) throw new Error('--deck "<nom du deck>" manquant');
    const found = await chargerDeck(values.deck, metas);
    if (found.status === "error") {
      console.error(`Deck introuvable : ${found.message}`);
      process.exitCode = 1;
      return;
    }
    guideDeck = { ...found, plafond: SANS_PLAFOND };
    if (values.collection) {
      const col = await chargerCollection(values.collection);
      if (col.status === "error") {
        console.error(`Collection introuvable : ${col.message}`);
        process.exitCode = 1;
        return;
      }
      guideDeck = { deck: found.deck, source: `${found.source} ; échanges et side limités aux ${col.cartes} cartes de la collection du joueur`, plafond: col.plafond };
    }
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
    if (guideDeck) {
      const { deck, source, plafond } = guideDeck;
      const slug = deck.name.normalize("NFD").replace(/\W+/g, "-").replace(/^-|-$/g, "").toLowerCase();
      const out = values.out ?? path.join(tmpdir(), "guides-deck", slug);
      // Un archétype méta étudié ne figure pas parmi ses propres adversaires.
      const field = metas.filter((m) => m.archetype !== deck.name);
      await runGuide(pool, defs, deck, field, learnedWeights(), { out, scale: Number(values.echelle), source, apprentissage: lireApprentissage(WEIGHTS_FILE), plafond });
      return;
    }
    throw new Error(`Commande inconnue : ${command}`);
  } finally {
    await pool.close();
  }
}

void main().finally(closeDb);
