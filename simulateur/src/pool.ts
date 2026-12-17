// Répartition des parties sur tous les cœurs (worker_threads, TypeScript chargé par tsx).
import { cpus } from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";
import type { Prior } from "./information";
import type { GameRecord } from "./match";
import type { MatchRecord } from "./match-bo3";
import type { AutojeuResult } from "./reseau/echantillons";
import type { CardDef } from "./types";
import type { MatchTask, Task, WorkerMessage } from "./worker";

export type Result = GameRecord & { tag?: string };
export type MatchResult = MatchRecord & { tag?: string };

export class Pool {
  private workers: Worker[];
  private nextId = 1;
  private pending = new Map<number, (r: unknown[]) => void>();
  private idle: Worker[];
  private queue: WorkerMessage[] = [];

  /** `priors` : decks méta, hypothèses de liste adverse quand elle est inconnue. */
  constructor(defs: CardDef[], priors: Prior[], size = Math.max(1, cpus().length - 1)) {
    const file = path.join(__dirname, "worker.ts");
    this.workers = Array.from({ length: size }, () => {
      // Amorce CommonJS : enregistre tsx dans le fil puis charge le worker TypeScript.
      const boot = `require("tsx/cjs/api").register(); require(${JSON.stringify(file)});`;
      const w = new Worker(boot, { eval: true, workerData: { defs, priors } });
      w.on("message", (msg: { id: number; results: unknown[] }) => {
        this.pending.get(msg.id)?.(msg.results);
        this.pending.delete(msg.id);
        this.idle.push(w);
        this.pump();
      });
      w.on("error", (e) => {
        throw e;
      });
      return w;
    });
    this.idle = this.workers.slice();
  }

  private pump() {
    while (this.idle.length > 0 && this.queue.length > 0) {
      const job = this.queue.shift();
      const w = this.idle.shift();
      if (job && w) w.postMessage(job);
    }
  }

  private async dispatch<T>(make: (id: number, i: number) => WorkerMessage, count: number, batch: number): Promise<T[]> {
    const chunks: Promise<T[]>[] = [];
    for (let i = 0; i < count; i += batch) {
      const id = this.nextId++;
      chunks.push(new Promise((resolve) => this.pending.set(id, resolve as (r: unknown[]) => void)));
      this.queue.push(make(id, i));
    }
    this.pump();
    return (await Promise.all(chunks)).flat();
  }

  /** Joue toutes les parties (par lots) et rend les relevés dans l'ordre des tâches. */
  run(tasks: Task[], batch = 10): Promise<Result[]> {
    return this.dispatch<Result>((id, i) => ({ id, kind: "partie", tasks: tasks.slice(i, i + batch) }), tasks.length, batch);
  }

  /** Joue tous les matchs Bo3 (par lots) et rend les relevés dans l'ordre des tâches. */
  runMatches(tasks: MatchTask[], batch = 4): Promise<MatchResult[]> {
    return this.dispatch<MatchResult>((id, i) => ({ id, kind: "bo3", tasks: tasks.slice(i, i + batch) }), tasks.length, batch);
  }

  /** Matchs d'auto-jeu de l'IA forte : résultats et décisions encodées, dans l'ordre des tâches. */
  runSelfPlay(tasks: MatchTask[], vocab: string[], batch = 2): Promise<AutojeuResult[]> {
    return this.dispatch<AutojeuResult>((id, i) => ({ id, kind: "autojeu", tasks: tasks.slice(i, i + batch), vocab }), tasks.length, batch);
  }

  async close() {
    await Promise.all(this.workers.map((w) => w.terminate()));
  }
}
