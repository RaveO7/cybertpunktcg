// Simulateur de parties Cyberpunk TCG : l'IA joue contre elle-même pour mesurer les matchups, les mains
// de départ, l'impact des cartes et les meilleures lignes de jeu d'un deck.
// Usage (depuis la racine) :
//   npx tsx scripts/simulate-matchs.ts demo [--seed 1] [--vs <archétype>]   une partie commentée
//   npx tsx scripts/simulate-matchs.ts apprendre [--gens 30] [--echelle 1]  apprentissage de l'IA par population
//   npx tsx scripts/simulate-matchs.ts etude [--out <dossier>]            étude complète du deck du joueur
//   npx tsx scripts/simulate-matchs.ts guide --deck "<nom>" [--out <dossier>] [--echelle 0.1] [--collection <e-mail ou id>]
//       guide complet d'un deck (production en lecture seule, sinon archétype méta) pour le tableau de bord ;
//       --collection : optimisation et side limités aux cartes que ce joueur possède (production, lecture seule)
//   npx tsx scripts/simulate-matchs.ts meilleur-deck [--out <dossier>] [--echelle 0.05] [--trios 8]
//       recherche du meilleur deck sur tous les trios de Legends permis, pour le tableau de bord
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { ADOPTION_THRESHOLD, evolveAi, headToHead } from "./simulateur/apprentissage";
import { closeDb, loadDefs, loadMetaDecks, representatives, USER_DECK } from "./simulateur/decks";
import { mulberry32, type DeckList } from "./simulateur/engine";
import { lireApprentissage, runGuide } from "./simulateur/guide";
import { chargerCollection, chargerDeck } from "./simulateur/guide/charger-deck";
import { SANS_PLAFOND, type Plafond } from "./simulateur/etude";
import { genomeFrom, learnedAgent, readAiFile, toOptions } from "./simulateur/genome-ia";
import { searchBestDeck } from "./simulateur/recherche";
import { ecrireResultats } from "./simulateur/recherche/sortie";
import { playGame } from "./simulateur/match";
import { Pool } from "./simulateur/pool";

const WEIGHTS_FILE = path.join(__dirname, "simulateur", "poids-appris.json");
const CANDIDATE_FILE = path.join(__dirname, "simulateur", "ia-candidate.json");

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    seed: { type: "string", default: "1" },
    vs: { type: "string" },
    gens: { type: "string", default: "30" },
    out: { type: "string" },
    deck: { type: "string" },
    echelle: { type: "string", default: "1" },
    trios: { type: "string", default: "8" },
    collection: { type: "string" },
  },
});

const learnedAgentNow = () => learnedAgent(WEIGHTS_FILE);

async function main() {
  const defsList = await loadDefs();
  const defs = new Map(defsList.map((d) => [d.code, d]));
  const metas = representatives(await loadMetaDecks());
  const command = positionals[0] ?? "demo";
  if (command === "demo") {
    const rival = metas.find((m) => !values.vs || m.name.toLowerCase().includes(values.vs.toLowerCase())) ?? metas[0];
    const w = learnedAgentNow();
    const rec = playGame(defs, [USER_DECK, rival], Number(values.seed), [w, w], { log: true });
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
      const scale = Number(values.echelle);
      const started = Date.now();
      const inPlace = learnedAgentNow();
      const { champion, history } = await evolveAi(pool, decks, genomeFrom(inPlace), {
        generations: Number(values.gens),
        population: 24,
        elite: 2,
        pairs: Math.max(2, Math.round(100 * scale)),
        hallSize: 4,
        rng,
        onGen: (g) =>
          console.log(
            `génération ${g.gen} : meilleure IA ${(g.candidateWinRate * 100).toFixed(1)} %` +
              (g.validated !== null ? `, revalidée ${(g.validated * 100).toFixed(1)} %` : "") +
              (g.accepted ? " → nouveau champion" : "") +
              ` (${Math.round((Date.now() - started) / 1000)} s)`,
          ),
      });
      // Adoption : le champion doit battre l'IA en place sur des parties neuves.
      const pairs = Math.max(10, Math.round(1000 * scale));
      const final = await headToHead(pool, decks, toOptions(champion), inPlace, pairs, 9_000_000, mulberry32(7));
      const adopted = final > ADOPTION_THRESHOLD;
      const file = adopted ? WEIGHTS_FILE : CANDIDATE_FILE;
      writeFileSync(file, JSON.stringify({ ...champion, history, finalVsDefault: final, date: new Date().toISOString() }, null, 1));
      console.log(
        `Champion contre l'IA en place : ${(final * 100).toFixed(1)} % de victoires sur ${pairs * 2} parties → ` +
          (adopted ? `adopté (${path.basename(file)})` : `non adopté, écrit dans ${path.basename(file)}`),
      );
      return;
    }
    if (command === "etude") {
      const out = values.out ?? path.join("docs", "simulations");
      mkdirSync(out, { recursive: true });
      const { runStudy } = await import("./simulateur/etude");
      await runStudy(pool, defs, USER_DECK, metas, learnedAgentNow(), out);
      return;
    }
    if (command === "meilleur-deck") {
      const out = values.out ?? path.join(tmpdir(), "meilleur-deck");
      const scale = Number(values.echelle);
      const started = Date.now();
      const log = (s: string) => console.log(`${s} (${Math.round((Date.now() - started) / 1000)} s)`);
      const ai = readAiFile(WEIGHTS_FILE);
      const result = await searchBestDeck(pool, defs, metas, learnedAgentNow(), { scale, trios: Number(values.trios), seed: Number(values.seed), log });
      const ia = ai ? `IA apprise du ${ai.date?.slice(0, 10) ?? "?"} (${Math.round(ai.finalVsDefault * 1000) / 10} % contre l'IA précédente)` : "IA par défaut";
      const n = await ecrireResultats(result, defs, { out, metas: metas.length, scale, ia });
      log(`Terminé : ${n} jeux de données dans ${out}`);
      return;
    }
    if (guideDeck) {
      const { deck, source, plafond } = guideDeck;
      const slug = deck.name.normalize("NFD").replace(/\W+/g, "-").replace(/^-|-$/g, "").toLowerCase();
      const out = values.out ?? path.join(tmpdir(), "guides-deck", slug);
      // Un archétype méta étudié ne figure pas parmi ses propres adversaires.
      const field = metas.filter((m) => m.archetype !== deck.name);
      await runGuide(pool, defs, deck, field, learnedAgentNow(), { out, scale: Number(values.echelle), source, apprentissage: lireApprentissage(WEIGHTS_FILE), plafond });
      return;
    }
    throw new Error(`Commande inconnue : ${command}`);
  } finally {
    await pool.close();
  }
}

void main().finally(closeDb);
