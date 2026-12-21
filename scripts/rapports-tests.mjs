// Lecture du rapport JSON de Playwright : tests instables (passés seulement à la relance).

/** Rapport Playwright (reporter json) → tests instables (`flaky`), un par appareil. */
export function instablesPlaywright(rapport) {
  const instables = [];
  const parcourir = (suite, titres) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        if (test.status === "flaky") instables.push({ test: `${[...titres, spec.title].join(" › ")} [${test.projectName}]`, fichier: `tests/e2e/${spec.file}` });
      }
    }
    for (const sous of suite.suites ?? []) parcourir(sous, sous.title && sous.title !== sous.file ? [...titres, sous.title] : titres);
  };
  for (const suite of rapport.suites ?? []) parcourir(suite, []);
  return instables;
}
