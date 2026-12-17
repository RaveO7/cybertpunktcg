// Lecture des rapports JSON de Playwright et de Vitest : échecs définitifs et tests instables (passés à la relance).
import path from "node:path";
import { specName } from "./selection-tests.mjs";

/** Rapport Playwright (reporter json) → échecs définitifs (`unexpected`) et instables (`flaky`). */
export function extrairePlaywright(rapport) {
  const echecs = [];
  const instables = [];
  const parcourir = (suite, titres) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const entree = { spec: specName(spec.file), fichier: `tests/e2e/${spec.file}`, test: [...titres, spec.title].join(" › "), appareil: test.projectName };
        if (test.status === "unexpected") echecs.push(entree);
        if (test.status === "flaky") instables.push({ test: `${entree.test} [${entree.appareil}]`, fichier: entree.fichier });
      }
    }
    for (const sous of suite.suites ?? []) parcourir(sous, sous.title && sous.title !== sous.file ? [...titres, sous.title] : titres);
  };
  for (const suite of rapport.suites ?? []) parcourir(suite, []);
  return { echecs, instables };
}

/** Rapport Vitest (reporter json) → tests en échec définitif ; un fichier qui ne charge pas compte comme un échec. */
export function extraireVitest(rapport, racine) {
  const echecs = [];
  for (const fichierTest of rapport.testResults ?? []) {
    const fichier = path.relative(racine, fichierTest.name).replaceAll("\\", "/");
    const assertions = fichierTest.assertionResults ?? [];
    for (const assertion of assertions) if (assertion.status === "failed") echecs.push({ fichier, test: assertion.fullName });
    if (fichierTest.status === "failed" && !assertions.some((a) => a.status === "failed")) echecs.push({ fichier, test: "(chargement du fichier)" });
  }
  return echecs;
}
