// Répartition des parties sur tous les cœurs (worker_threads, TypeScript chargé par tsx).
import { cpus } from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";
import type { GameRecord } from "./match";
import type { CardDef } from "./types";
import type { Task } from "./worker";

export type Result = GameRecord & { tag?: string };

export class Pool {
  private workers: Worker[];
  private nextId = 1;
  private pending = new Map<number, (r: Result[]) => void>();
  private idle: Worker[];
  private queue: { id: number; tasks: Task[] }[] = [];

  constructor(defs: CardDef[], size = Math.max(1, cpus().length - 1)) {
    const file = path.join(__dirname, "worker.ts");
    this.workers = Array.from({ length: size }, () => {
      // Amorce CommonJS : enregistre tsx dans le fil puis charge le worker TypeScript.
      const boot = `require("tsx/cjs/api").register(); require(${JSON.stringify(file)});`;
      const w = new Worker(boot, { eval: true, workerData: { defs } });
      w.on("message", (msg: { id: number; results: Result[] }) => {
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

  /** Joue toutes les tâches (par lots) et rend les relevés dans l'ordre des tâches. */
  async run(tasks: Task[], batch = 10): Promise<Result[]> {
    const chunks: Promise<Result[]>[] = [];
    for (let i = 0; i < tasks.length; i += batch) {
      const id = this.nextId++;
      chunks.push(new Promise((resolve) => this.pending.set(id, resolve)));
      this.queue.push({ id, tasks: tasks.slice(i, i + batch) });
    }
    this.pump();
    return (await Promise.all(chunks)).flat();
  }

  async close() {
    await Promise.all(this.workers.map((w) => w.terminate()));
  }
}
