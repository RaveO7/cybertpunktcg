// Reporter Playwright de reprise : note dans <git-common-dir>/claude-verify/reprise.json, au fil des tests, quels
// couples spec × appareil ont réussi, pour qu'une vérification interrompue ne rejoue que le reste
// (scripts/verify-reprise.mjs). Sans les variables E2E_REPRISE_*, il ne fait rien (essais à la main, captures).
import path from "node:path";
import { avecPasse, avecPlan, cleCellule, modifierReprise } from "../../../scripts/verify-reprise.mjs";

const PAUSE_MS = 2_000;

export default class Reprise {
  dossier = process.env.E2E_REPRISE_DOSSIER;
  arbre = process.env.E2E_REPRISE_ARBRE;
  empreinte = process.env.E2E_REPRISE_EMPREINTE;
  actif = Boolean(this.dossier && this.arbre && this.empreinte);
  passes = [];
  derniereEcriture = 0;

  cle(test) {
    return cleCellule(path.basename(test.location.file, ".spec.ts"), test.parent.project()?.name ?? "");
  }

  onBegin(_config, suite) {
    if (!this.actif) return;
    const totaux = {};
    // Tous les couples demandés, y compris ceux sans test (total 0 : rien à rejouer).
    for (const projet of JSON.parse(process.env.E2E_REPRISE_PROJETS ?? "[]")) {
      for (const spec of JSON.parse(process.env.E2E_REPRISE_SPECS ?? "[]")) totaux[cleCellule(spec, projet)] = 0;
    }
    for (const test of suite.allTests()) totaux[this.cle(test)] = (totaux[this.cle(test)] ?? 0) + 1;
    modifierReprise(this.dossier, (etat) => avecPlan(etat, this.arbre, totaux, this.empreinte));
  }

  onTestEnd(test, result) {
    // Réussi, ou ignoré volontairement (test.skip) : comme dans progression.mjs, rien à rejouer.
    if (!this.actif || (result.status !== "passed" && result.status !== "skipped")) return;
    this.passes.push(this.cle(test));
    if (Date.now() - this.derniereEcriture > PAUSE_MS) this.ecrire();
  }

  onEnd() {
    if (this.actif) this.ecrire();
  }

  ecrire() {
    this.derniereEcriture = Date.now();
    const cles = this.passes.splice(0);
    if (cles.length === 0) return;
    modifierReprise(this.dossier, (etat) => cles.reduce((acc, cle) => avecPasse(acc, this.arbre, cle), etat));
  }

  printsToStdio() {
    return false;
  }
}
