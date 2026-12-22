// Banc de vérification : une seule vérification lourde (train, e2e) à la fois sur la machine, tous dossiers et
// dépôts confondus. Chaque demande dépose un ticket ; le plus ancien ticket dont le processus vit détient le banc,
// les autres attendent leur tour. Un ticket dont le processus est mort est supprimé au passage.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const DOSSIER_BANC = process.env.BANC_DOSSIER ?? path.join(os.tmpdir(), "claude-banc");

export function vivant(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM : le processus existe mais appartient à un autre utilisateur.
    return error.code === "EPERM";
  }
}

/** Tickets vivants, du plus ancien au plus récent ; les tickets morts ou illisibles sont supprimés. */
export function tickets(dossier = DOSSIER_BANC, estVivant = vivant) {
  mkdirSync(dossier, { recursive: true });
  const vivants = [];
  for (const nom of readdirSync(dossier).filter((f) => f.endsWith(".json")).sort()) {
    const fichier = path.join(dossier, nom);
    let ticket;
    try {
      ticket = JSON.parse(readFileSync(fichier, "utf8"));
    } catch {
      // Ticket en cours d'écriture ou abîmé : ignoré à ce passage, repris au suivant s'il devient lisible.
      continue;
    }
    if (estVivant(ticket.pid)) vivants.push({ ...ticket, fichier });
    else rmSync(fichier, { force: true });
  }
  return vivants;
}

// Banc des vérifications rapides (fin de tâche de chaque session) : plusieurs places, sinon N sessions lancent
// chacune typecheck + lint + Vitest en même temps et saturent le processeur.
export const DOSSIER_BANC_RAPIDE = process.env.BANC_RAPIDE_DOSSIER ?? path.join(os.tmpdir(), "claude-banc-rapide");

/**
 * Attend une des `places` du banc puis la garde jusqu'à `liberer()` ou la fin du processus.
 * `journal` reçoit les changements de position (« en attente du banc : 1 devant … »).
 * @param {{ libelle?: string, dossier?: string, places?: number, pid?: number, sondageMs?: number, journal?: (message: string) => void }} [options]
 * @returns {Promise<() => void>}
 */
export async function prendreBanc({ libelle, dossier = DOSSIER_BANC, places = 1, pid = process.pid, sondageMs = 2_000, journal = console.log } = {}) {
  mkdirSync(dossier, { recursive: true });
  // Horodatage sur 15 chiffres : l'ordre alphabétique des noms est l'ordre d'arrivée.
  const fichier = path.join(dossier, `${String(Date.now()).padStart(15, "0")}-${pid}.json`);
  writeFileSync(fichier, JSON.stringify({ pid, libelle, dossier: process.cwd(), depuis: new Date().toISOString() }));
  const liberer = () => rmSync(fichier, { force: true });
  process.once("exit", liberer);
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { liberer(); process.exit(130); });

  let derniere = "";
  for (;;) {
    const file = tickets(dossier);
    const rang = file.findIndex((t) => t.fichier === fichier);
    if (rang === -1) throw new Error("ticket du banc disparu");
    if (rang < places) return liberer;
    const devant = file[0];
    const message = `– en attente du banc : ${rang - places + 1} devant (en cours : ${devant.libelle ?? "?"}, ${devant.dossier}, depuis ${devant.depuis})`;
    if (message !== derniere) journal(message);
    derniere = message;
    await new Promise((resoudre) => setTimeout(resoudre, sondageMs));
  }
}
