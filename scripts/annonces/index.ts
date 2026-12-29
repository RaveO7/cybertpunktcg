import { analyseNew } from "./analyser";

analyseNew(process.argv.includes("--refaire")).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
