// Boucle d'entraînement des réseaux par auto-jeu, à la manière d'AlphaZero. Chaque itération :
//   1. matchs Bo3 de l'IA forte contre elle-même (meilleur réseau courant, exploration : température et bruit de
//      Dirichlet), décisions écrites au fil des lots dans iter-<k>/echantillons.jsonl ;
//   2. entraînement PyTorch (entrainer.py) sur les dernières itérations, en partant du meilleur réseau ;
//   3. le nouveau réseau ne devient le meilleur que s'il bat le meilleur courant à plus de 55 %.
// L'état (etat.json) est écrit après chaque itération : une relance reprend après la dernière terminée.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { AgentSpec } from "../agents";
import { ADOPTION_THRESHOLD } from "../apprentissage";
import { mulberry32, type DeckList } from "../engine";
import type { GreedyOptions } from "../ia";
import { strongSpec } from "../ia-forte";
import type { Pool } from "../pool";
import { actionSize, inputSize, makeVocab } from "./encodage";

const iterationSchema = z.object({ iteration: z.number().int(), echantillons: z.number().int(), taux: z.number().nullable(), accepte: z.boolean(), secondes: z.number() });
const etatSchema = z.object({ vocab: z.array(z.string()), meilleur: z.string().nullable(), iterations: z.array(iterationSchema) });

export type Iteration = z.infer<typeof iterationSchema>;
export type EtatEntrainement = z.infer<typeof etatSchema>;

export function lireEtat(dossier: string): EtatEntrainement | null {
  const f = path.join(dossier, "etat.json");
  return existsSync(f) ? etatSchema.parse(JSON.parse(readFileSync(f, "utf8"))) : null;
}

/** Après une itération : le nouveau réseau ne remplace le meilleur que s'il le bat à plus de 55 %. */
export function apresIteration(etat: EtatEntrainement, it: Omit<Iteration, "accepte">, modele: string): EtatEntrainement {
  const accepte = it.taux !== null && it.taux > ADOPTION_THRESHOLD;
  return { ...etat, meilleur: accepte ? modele : etat.meilleur, iterations: [...etat.iterations, { ...it, accepte }] };
}

/** Python de l'entraînement : celui de simulateur/.venv s'il existe, sinon celui du système ; PyTorch requis. */
export function pythonEntrainement(): { status: "ok"; python: string; appareil: string } | { status: "error"; message: string } {
  const venv = [path.join(RACINE, ".venv", "Scripts", "python.exe"), path.join(RACINE, ".venv", "bin", "python")].find(existsSync);
  const python = venv ?? "python";
  const r = spawnSync(python, ["-c", "import torch;print('GPU ' + torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'processeur')"], { encoding: "utf8" });
  if (r.status !== 0) return { status: "error", message: `PyTorch introuvable pour ${python}. Installer : voir simulateur/src/reseau/requirements.txt` };
  return { status: "ok", python, appareil: r.stdout.trim() };
}

export type AutojeuOptions = {
  dossier: string;
  iterations: number;
  matchs: number;
  partiesEvaluation: number;
  /** Itérations dont les échantillons servent à l'entraînement (fenêtre glissante). */
  fenetre: number;
  reglages: { simulations: number; cPuct: number; T: number };
  python: string;
  log: (s: string) => void;
};

/** Racine du simulateur (dossier simulateur/) : venv Python et données d'entraînement. */
export const RACINE = path.join(__dirname, "..", "..");

const CHUNK = 100;

function selfPlaySpec(o: AutojeuOptions, w: GreedyOptions, reseau: string | null): AgentSpec {
  const s = strongSpec({ ...o.reglages, reseau }, w);
  if (s.niveau !== "forte") throw new Error("IA forte attendue");
  return { ...s, mcts: { ...s.mcts, temperature: { tau: 1, tours: 2 }, dirichlet: { alpha: 0.3, eps: 0.25 } } };
}

export async function boucleAutojeu(pool: Pool, decks: DeckList[], w: GreedyOptions, codes: string[], o: AutojeuOptions, duel: (a: AgentSpec, b: AgentSpec, parties: number, seed: number) => Promise<number>): Promise<EtatEntrainement> {
  mkdirSync(o.dossier, { recursive: true });
  // Chemins absolus : les fils de calcul et une reprise depuis un autre dossier courant retrouvent les modèles.
  o = { ...o, dossier: path.resolve(o.dossier) };
  let etat: EtatEntrainement = lireEtat(o.dossier) ?? { vocab: codes, meilleur: null, iterations: [] };
  const vocab = makeVocab(etat.vocab);
  writeFileSync(path.join(o.dossier, "meta.json"), JSON.stringify({ vocab: etat.vocab, D: inputSize(vocab), A: actionSize(vocab) }));
  if (etat.iterations.length > 0) o.log(`Reprise après l'itération ${etat.iterations.length}`);
  for (let k = etat.iterations.length + 1; k <= o.iterations; k++) {
    const t0 = Date.now();
    const dir = path.join(o.dossier, `iter-${k}`);
    // Itération interrompue : ses échantillons partiels sont refaits.
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const fichier = path.join(dir, "echantillons.jsonl");
    const spec = selfPlaySpec(o, w, etat.meilleur);
    const rng = mulberry32(1_000 + k);
    let n = 0;
    for (let s = 0; s < o.matchs; s += CHUNK) {
      const tasks = Array.from({ length: Math.min(CHUNK, o.matchs - s) }, (_, i) => ({
        decks: [decks[Math.floor(rng() * decks.length)], decks[Math.floor(rng() * decks.length)]] as [DeckList, DeckList],
        seed: 70_000_000 + k * 100_000 + s + i,
        agents: [spec, spec] as [AgentSpec, AgentSpec],
      }));
      const res = await pool.runSelfPlay(tasks, etat.vocab);
      const lignes = res.flatMap((r) => r.echantillons.map((e) => JSON.stringify(e)));
      appendFileSync(fichier, lignes.join("\n") + "\n");
      n += lignes.length;
      o.log(`  itération ${k} : ${Math.min(s + CHUNK, o.matchs)}/${o.matchs} matchs d'auto-jeu, ${n} décisions`);
    }
    const donnees = Array.from({ length: Math.min(o.fenetre, k) }, (_, j) => path.join(o.dossier, `iter-${k - j}`, "echantillons.jsonl"));
    const modele = path.join(dir, "modele.json");
    const args = [path.join(__dirname, "entrainer.py"), "--meta", path.join(o.dossier, "meta.json"), "--donnees", ...donnees, "--sortie", modele, ...(etat.meilleur ? ["--init", etat.meilleur] : [])];
    const r = spawnSync(o.python, args, { stdio: "inherit", env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
    if (r.status !== 0) throw new Error(`Entraînement PyTorch en échec (code ${r.status})`);
    const contre = strongSpec({ ...o.reglages, reseau: etat.meilleur }, w);
    const taux = await duel(strongSpec({ ...o.reglages, reseau: modele }, w), contre, o.partiesEvaluation, 80_000_000 + k * 10_000);
    etat = apresIteration(etat, { iteration: k, echantillons: n, taux, secondes: Math.round((Date.now() - t0) / 1000) }, modele);
    writeFileSync(path.join(o.dossier, "etat.json"), JSON.stringify(etat, null, 1));
    o.log(`Itération ${k} : nouveau réseau ${(taux * 100).toFixed(1)} % contre ${contre.niveau === "forte" && contre.reseau ? "le meilleur réseau" : "Monte-Carlo sans réseau"} → ${etat.meilleur === modele ? "nouveau meilleur" : "refusé"}`);
  }
  return etat;
}
