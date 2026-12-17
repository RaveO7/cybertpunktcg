// Simulateur de parties Cyberpunk TCG : l'IA joue contre elle-même pour mesurer les matchups (matchs Bo3), les
// mains de départ, l'impact des cartes et les meilleures lignes de jeu d'un deck.
// Données : base de production du jeu en lecture seule (SIM_DATABASE_URL dans simulateur/.env, voir base.ts).
// Usage (depuis le dossier simulateur/) :
//   npm run sim -- demo [--seed 1] [--vs <archétype>]   une partie commentée (IA publiée)
//   npm run sim -- apprendre [--gens 30] [--echelle 1]  apprentissage de l'IA rapide par population
//   npm run sim -- etude [--out <dossier>]            étude complète du deck du joueur (IA rapide)
//   npm run sim -- guide --deck "<nom>" --mode rapide|normal|long [--out <dossier>] [--echelle x]
//       [--retirer "1 Pyramid Song; 3 Towerfall"] : cartes à sortir du deck, remplacées par les meilleures permises
//       [--collection <e-mail ou id>] [--contre "<deck visé>"] : guide complet d'un deck (production en lecture
//       seule, sinon archétype méta) pour le tableau de bord ; --collection : optimisation et side limités aux
//       cartes que ce joueur possède ; --contre : un seul adversaire (deck d'un joueur ou archétype méta)
//   npm run sim -- meilleur-deck --mode rapide|normal|long [--out <dossier>] [--echelle x] [--trios n]
//       [--collection <e-mail ou id>] : recherche du meilleur deck sur tous les trios de Legends permis, pour le
//       tableau de bord ; --collection : seulement les Legends et cartes possédées, dans la limite des exemplaires
//   npm run sim -- duel --a rapide --b mcts:200 [--parties 200]
//       taux de victoire d'une IA contre une autre (rapide, forte, candidate, mcts:<simulations>[:<T>]), sans rien adopter
//   npm run sim -- entrainer --etape mcts [--simulations 50] [--parties 2000]
//       étape 1 de l'IA forte : Monte-Carlo sans réseau, adoptée (ia-forte.json) si elle bat l'IA en place à plus de 55 %
//   npm run sim -- entrainer --etape reseau --mode rapide|normal|long [--parties 2000]
//       [--echelle x] [--out <dossier>]
//       étape 2 : réseaux politique/valeur par auto-jeu (PyTorch, reprise automatique depuis data/ia-entrainement),
//       adoptés (reseau/modele.json) si l'IA forte avec réseau bat l'IA en place à plus de 55 %
//   npm run sim -- premier-joueur [--parties 60]
//       part des parties gagnées par le premier joueur entre les decks méta (IA rapide, --parties par paire de
//       decks), écrite dans premier-joueur.json : décide si le perdant d'une partie de Bo3 commence la suivante
// Sans --mode, guide, meilleur-deck et entrainer --etape reseau affichent les modes et leur durée estimée, puis s'arrêtent.
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import type { SimContext } from "./agents";
import { ADOPTION_THRESHOLD, evolveAi, headToHead } from "./apprentissage";
import { iasPour, SIM_DIR, WEIGHTS_FILE } from "./choix-ia";
import { closeDb, loadDefs, loadMetaDecks, representatives, USER_DECK, type MetaDeck } from "./decks";
import { mulberry32, type DeckList } from "./engine";
import { duel, etapeMcts, etapeReseau, MCTS_PAR_DEFAUT, specNommee } from "./entrainement";
import { SANS_PLAFOND, type Plafond } from "./etude/commun";
import { genomeFrom, toOptions } from "./genome-ia";
import { lireApprentissage, runGuide } from "./guide";
import { chargerCollection, chargerDeck } from "./guide/charger-deck";
import { lireRetraits, type Retraits } from "./guide/completer";
import { priorsOf } from "./information";
import { playGame } from "./match";
import { lireMode, tableModes } from "./modes";
import { Pool } from "./pool";
import { ecrireMesure, mesurerPremier, perdantCommence } from "./premier-joueur";
import { pythonEntrainement } from "./reseau/autojeu";
import { searchBestDeck } from "./recherche";
import { possibleTrios } from "./recherche/regles";
import { ecrireResultats } from "./recherche/sortie";
import { rapide } from "./agents";

const CANDIDATE_FILE = path.join(SIM_DIR, "ia-candidate.json");

const slugDe = (name: string) => name.normalize("NFD").replace(/\W+/g, "-").replace(/^-|-$/g, "").toLowerCase();

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    seed: { type: "string", default: "1" },
    vs: { type: "string" },
    gens: { type: "string", default: "30" },
    out: { type: "string" },
    deck: { type: "string" },
    mode: { type: "string" },
    echelle: { type: "string" },
    trios: { type: "string" },
    collection: { type: "string" },
    contre: { type: "string" },
    retirer: { type: "string" },
    etape: { type: "string" },
    simulations: { type: "string" },
    parties: { type: "string" },
    a: { type: "string", default: "forte" },
    b: { type: "string", default: "rapide" },
  },
});

async function main() {
  const command = positionals[0] ?? "demo";
  const modeCmd = command === "guide" ? "guide" : command === "meilleur-deck" ? "meilleurDeck" : command === "entrainer" && values.etape === "reseau" ? "entrainer" : null;
  const mode = modeCmd ? lireMode(values.mode, modeCmd) : null;
  if (mode?.status === "error") {
    console.error(mode.message);
    process.exitCode = 1;
    return;
  }
  if (mode && modeCmd) console.log(`Mode ${mode.mode} (${mode.volumes.duree[modeCmd]} estimées) :\n${tableModes(modeCmd)}`);
  const volumes = mode?.status === "ok" ? mode.volumes : null;
  const scale = values.echelle ? Number(values.echelle) : (volumes?.echelle ?? 1);

  const defsList = await loadDefs();
  const defs = new Map(defsList.map((d) => [d.code, d]));
  const allMetas = await loadMetaDecks();
  const metas = representatives(allMetas);
  // Toutes les listes méta (pas seulement les représentants) : hypothèses de liste adverse en partie 1.
  const priors = priorsOf(allMetas);
  const ctx: SimContext = { defs, priors };
  const ias = iasPour(volumes);

  if (command === "demo") {
    const rival = metas.find((m) => !values.vs || m.name.toLowerCase().includes(values.vs.toLowerCase())) ?? metas[0];
    const rec = playGame(ctx, [USER_DECK, rival], Number(values.seed), [ias.publiee, ias.publiee], { log: true });
    console.log(rec.log?.join("\n"));
    console.log(`Vainqueur : J${rec.winner} (J0 = ${USER_DECK.name}, J1 = ${rival.name}), ${rec.turns} tours — ${ias.labels.publiee}`);
    return;
  }
  const echec = (message: string) => {
    console.error(message);
    process.exitCode = 1;
  };
  // Collection du joueur (guide, meilleur-deck) : exemplaires utilisables par carte, Legends comprises.
  let collection: { plafond: Plafond; cartes: number } | null = null;
  if (values.collection) {
    const col = await chargerCollection(values.collection);
    if (col.status === "error") return echec(`Collection introuvable : ${col.message}`);
    collection = col;
  }
  const plafond = collection?.plafond ?? SANS_PLAFOND;
  let guideDeck: { deck: DeckList; source: string; adversaires: MetaDeck[]; suffixe: string; retraits: Retraits } | null = null;
  if (command === "guide") {
    if (!values.deck) return echec('--deck "<nom du deck>" manquant');
    const found = await chargerDeck(values.deck, metas);
    if (found.status === "error") return echec(`Deck introuvable : ${found.message}`);
    let source = found.source + (collection ? ` ; échanges et side limités aux ${collection.cartes} cartes de la collection du joueur` : "");
    // Un archétype méta étudié ne figure pas parmi ses propres adversaires.
    let adversaires = metas.filter((m) => m.archetype !== found.deck.name);
    let suffixe = "";
    if (values.contre) {
      const cible = await chargerDeck(values.contre, metas);
      if (cible.status === "error") return echec(`Deck visé introuvable : ${cible.message}`);
      // Duel ciblé : ce deck est le seul adversaire (matchups, plan de jeu, mains et side dédiés).
      adversaires = [{ ...cible.deck, archetype: cible.deck.name, appearances: 1, bestPlacement: 99 }];
      source += ` ; étudié contre un seul adversaire : ${cible.source}`;
      suffixe = `-contre-${slugDe(cible.deck.name)}`;
    }
    let retraits: Retraits = {};
    if (values.retirer) {
      const lus = lireRetraits(values.retirer, found.deck, defs);
      if (lus.status === "error") return echec(`--retirer : ${lus.message}`);
      retraits = lus.retraits;
      source += ` ; retirés à la demande : ${values.retirer}`;
    }
    guideDeck = { deck: found.deck, source, adversaires, suffixe, retraits };
  }
  if (command === "meilleur-deck" && possibleTrios(defs, plafond).length === 0)
    return echec("Aucun trio de Legends possédé ne permet un deck de 40 cartes avec les exemplaires de la collection");
  const pool = new Pool(defsList, priors);
  try {
    if (command === "apprendre") {
      const decks = [USER_DECK, ...metas];
      const rng = mulberry32(Number(values.seed));
      const started = Date.now();
      const inPlace = ias.rapide;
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
      const final = await headToHead(pool, decks, rapide(toOptions(champion)), rapide(inPlace), pairs, 9_000_000, mulberry32(7));
      const adopted = final > ADOPTION_THRESHOLD;
      const file = adopted ? WEIGHTS_FILE : CANDIDATE_FILE;
      writeFileSync(file, JSON.stringify({ ...champion, history, finalVsDefault: final, date: new Date().toISOString() }, null, 1));
      console.log(
        `Champion contre l'IA en place : ${(final * 100).toFixed(1)} % de victoires sur ${pairs * 2} parties → ` +
          (adopted ? `adopté (${path.basename(file)})` : `non adopté, écrit dans ${path.basename(file)}`),
      );
      return;
    }
    if (command === "duel") {
      const a = specNommee(values.a, ias.rapide);
      const b = specNommee(values.b, ias.rapide);
      if (a.status === "error" || b.status === "error") throw new Error(a.status === "error" ? a.message : b.status === "error" ? b.message : "");
      const parties = Number(values.parties ?? 200);
      const started = Date.now();
      const taux = await duel(pool, [USER_DECK, ...metas], a.spec, b.spec, parties, Number(values.seed) * 1_000_003);
      console.log(`${values.a} contre ${values.b} : ${(taux * 100).toFixed(1)} % sur ${parties} parties (${Math.round((Date.now() - started) / 1000)} s)`);
      return;
    }
    if (command === "premier-joueur") {
      const parPaire = Number(values.parties ?? 60);
      const m = await mesurerPremier(pool, metas, ias.rapide, parPaire);
      ecrireMesure(m);
      console.log(
        `Premier joueur : ${(m.tauxPremier * 100).toFixed(1)} % sur ${m.parties} parties (${metas.length} decks méta) → ` +
          `le perdant d'une partie ${perdantCommence() ? "commence" : "laisse commencer"} la suivante`,
      );
      return;
    }
    if (command === "entrainer" && values.etape === "mcts") {
      const parties = Number(values.parties ?? 2000);
      const reglages = { ...MCTS_PAR_DEFAUT, simulations: Number(values.simulations ?? MCTS_PAR_DEFAUT.simulations), reseau: null };
      console.log(`Étape 1 : IA Monte-Carlo (${reglages.simulations} simulations) contre l'IA en place, ${parties} parties`);
      const r = await etapeMcts(pool, [USER_DECK, ...metas], ias.rapide, reglages, parties);
      console.log(`${(r.taux * 100).toFixed(1)} % contre l'IA ${r.contre} → ${r.adopted ? `adoptée (${path.basename(r.file)})` : `non adoptée, écrite dans ${path.basename(r.file)}`}`);
      return;
    }
    if (command === "entrainer" && values.etape === "reseau" && mode) {
      const py = pythonEntrainement();
      if (py.status === "error") throw new Error(py.message);
      const iterations = mode.volumes.entrainement.iterations;
      const matchs = Math.max(2, Math.round(mode.volumes.entrainement.matchs * (values.echelle ? scale : 1)));
      const parties = Number(values.parties ?? 2000);
      const started = Date.now();
      const log = (s: string) => console.log(`${s} (${Math.round((Date.now() - started) / 1000)} s)`);
      log(`Étape 2 : réseaux par auto-jeu, ${iterations} itérations de ${matchs} matchs, entraînement sur ${py.appareil}`);
      const r = await etapeReseau(pool, [USER_DECK, ...metas], ias.rapide, [...defs.keys()].sort(), { iterations, matchs, parties, python: py.python, dossier: values.out, log });
      if (r.status === "aucun") log("Aucun réseau n'a battu Monte-Carlo sans réseau : rien d'adopté");
      else log(`Meilleur réseau : ${(r.taux * 100).toFixed(1)} % contre l'IA ${r.contre} → ${r.adopted ? `adopté (${path.basename(r.file)})` : `non adopté, écrit dans ${path.basename(r.file)}`}`);
      return;
    }
    if (command === "etude") {
      const out = values.out ?? path.join(tmpdir(), "etude");
      mkdirSync(out, { recursive: true });
      const { runStudy } = await import("./etude");
      await runStudy(pool, ctx, USER_DECK, metas, ias.rapide, out);
      return;
    }
    if (command === "meilleur-deck" && mode) {
      const out = values.out ?? path.join(tmpdir(), collection ? "meilleur-deck-collection" : "meilleur-deck");
      const started = Date.now();
      const log = (s: string) => console.log(`${s} (${Math.round((Date.now() - started) / 1000)} s)`);
      const trios = values.trios ? Number(values.trios) : mode.volumes.trios;
      const cartes = collection ? `collection du joueur (${collection.cartes} cartes différentes, exemplaires possédés)` : "toutes les cartes jouables";
      log(`Cartes utilisables : ${cartes}`);
      const result = await searchBestDeck(pool, defs, metas, ias, { scale, trios, seed: Number(values.seed), matchsPublies: mode.volumes.matchsPublies, plafond, log });
      const n = await ecrireResultats(result, defs, { out, metas: metas.length, scale, mode: mode.mode, iaVolume: ias.labels.volume, iaPubliee: ias.labels.publiee, cartes });
      log(`Terminé : ${n} jeux de données dans ${out}`);
      return;
    }
    if (guideDeck && mode) {
      const { deck, source, adversaires, suffixe, retraits } = guideDeck;
      const out = values.out ?? path.join(tmpdir(), "guides-deck", slugDe(deck.name) + suffixe);
      await runGuide(pool, ctx, deck, adversaires, ias, {
        out,
        scale,
        matchsPublies: mode.volumes.matchsPublies,
        source,
        apprentissage: lireApprentissage(WEIGHTS_FILE),
        plafond,
        retraits,
        methode: { mode: mode.mode, iaVolume: ias.labels.volume, iaPubliee: ias.labels.publiee },
      });
      return;
    }
    throw new Error(`Commande inconnue : ${command}`);
  } finally {
    await pool.close();
  }
}

void main().finally(closeDb);
