// Reporter Playwright d'avancement : « e2e 123/432 · 2 échecs · 6 min » dans la sortie, et le même état dans
// <tmp>/claude-tests/<pid>.json, que la barre d'état de Claude Code affiche tant que les tests tournent.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const DOSSIER = path.join(os.tmpdir(), "claude-tests");
const PAS = 20;

export default class Progression {
  fichier = path.join(DOSSIER, `${process.pid}.json`);
  total = 0;
  fait = 0;
  echecs = 0;
  debut = Date.now();

  onBegin(_config, suite) {
    this.total = suite.allTests().length;
    mkdirSync(DOSSIER, { recursive: true });
    this.ecrire();
    console.log(`e2e : ${this.total} tests à passer`);
  }

  onTestEnd(test, result) {
    // Un test compte une fois, à son dernier essai (réussi, ignoré ou relances épuisées).
    if (result.status !== "passed" && result.status !== "skipped" && result.retry < test.retries) return;
    this.fait += 1;
    if (result.status !== "passed" && result.status !== "skipped") this.echecs += 1;
    this.ecrire();
    if (this.fait % PAS === 0 || this.fait === this.total) console.log(`e2e ${this.resume()}`);
  }

  onEnd() {
    rmSync(this.fichier, { force: true });
  }

  resume() {
    const minutes = Math.round((Date.now() - this.debut) / 60_000);
    return `${this.fait}/${this.total}${this.echecs ? ` · ${this.echecs} échec${this.echecs > 1 ? "s" : ""}` : ""} · ${minutes} min`;
  }

  ecrire() {
    const etat = { pid: process.pid, dossier: path.basename(process.cwd()), fait: this.fait, total: this.total, echecs: this.echecs, debut: this.debut };
    writeFileSync(this.fichier, JSON.stringify(etat));
  }

  printsToStdio() {
    return false;
  }
}
