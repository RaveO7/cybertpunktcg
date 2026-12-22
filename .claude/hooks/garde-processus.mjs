// Hook PreToolUse (Bash, PowerShell) : refuse l'arrÃªt global de processus (taskkill /IM, Stop-Process -Name, pkillâ€¦)
// et l'arrÃªt d'une vÃ©rification d'une autre session ; un PID prÃ©cis reste permis. RÃ¨gles : scripts/garde-processus.mjs.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const input = JSON.parse(readFileSync(0, "utf8"));
const ligne = String(input.tool_input?.command ?? "");
if (!/\b(taskkill|Stop-Process|spps|pkill|killall|kill|wmic|Terminate)\b/i.test(ligne)) process.exit(0);

const cwd = input.cwd && existsSync(input.cwd) ? input.cwd : process.cwd();
const racine = process.env.CLAUDE_PROJECT_DIR ?? cwd;
const fichierRegles = path.join(racine, "scripts", "garde-processus.mjs");
if (!existsSync(fichierRegles)) process.exit(0);
// RÃ¨gles illisibles (erreur de syntaxe en cours d'Ã©ditionâ€¦) : on refuse plutÃ´t que de laisser passer (code 2).
const regles = await import(pathToFileURL(fichierRegles).href).catch((error) => {
  console.error(`Garde processus : rÃ¨gles illisibles (${error.message}), arrÃªt de processus refusÃ©.`);
  process.exit(2);
});
const banc = await import(pathToFileURL(path.join(racine, "scripts", "banc.mjs")).href);
const tickets = [...banc.tickets(banc.DOSSIER_BANC), ...banc.tickets(banc.DOSSIER_BANC_RAPIDE)];

const decision = regles.decider({ ligne, tickets, dossier: racine });
if (!decision.ok) {
  console.error(`Garde processus : ${decision.message}`);
  process.exit(2);
}
process.exit(0);
