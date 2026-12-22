// Lecture et écriture des fichiers JSON de vérification. À part de verify-registre.mjs, qui importe
// appareils-e2e.mjs : playwright.config.ts le charge déjà converti en CommonJS, et le rapporteur de reprise
// (tests/e2e/setup/reprise.mjs) n'y trouverait plus ses exports ; aucun test e2e ne démarrerait.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export function lireJson(fichier, defaut) {
  if (!existsSync(fichier)) return defaut;
  try {
    return JSON.parse(readFileSync(fichier, "utf8"));
  } catch {
    // Fichier abîmé (coupure pendant l'écriture) : repartir de zéro ne fait que relancer une vérification.
    return defaut;
  }
}

/** Écriture atomique : un lecteur ne voit jamais un fichier à moitié écrit. */
export function ecrireJson(fichier, valeur) {
  mkdirSync(path.dirname(fichier), { recursive: true });
  const temporaire = `${fichier}.${process.pid}.tmp`;
  writeFileSync(temporaire, JSON.stringify(valeur, null, 2));
  renameSync(temporaire, fichier);
}
