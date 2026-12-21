// Reporter Vitest de la vérification e2e : le rapport JSON de Vitest ne dit pas qu'un test n'a réussi qu'à la relance,
// ce reporter le note (testCase.diagnostic().flaky) dans le fichier VITEST_INSTABLES_FICHIER.
import { writeFileSync } from "node:fs";
import path from "node:path";

export default class InstablesReporter {
  instables = [];

  onTestCaseResult(testCase) {
    if (!testCase.diagnostic()?.flaky) return;
    this.instables.push({ test: testCase.fullName, fichier: path.relative(process.cwd(), testCase.module.moduleId).replaceAll("\\", "/") });
  }

  onTestRunEnd() {
    if (process.env.VITEST_INSTABLES_FICHIER) writeFileSync(process.env.VITEST_INSTABLES_FICHIER, JSON.stringify(this.instables));
  }
}
