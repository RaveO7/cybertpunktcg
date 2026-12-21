import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import { prendreBanc, tickets } from "../../scripts/banc.mjs";

let dossier: string;
beforeEach(() => {
  dossier = mkdtempSync(path.join(os.tmpdir(), "banc-test-"));
});
afterEach(() => rmSync(dossier, { recursive: true, force: true }));

const ticket = (horodatage: number, pid: number) =>
  writeFileSync(path.join(dossier, `${String(horodatage).padStart(15, "0")}-${pid}.json`), JSON.stringify({ pid, libelle: `pid ${pid}`, dossier: "x", depuis: "t" }));

describe("banc de vérification", () => {
  it("range les tickets par ordre d'arrivée et supprime ceux des processus morts", () => {
    ticket(3, 30);
    ticket(1, 10);
    ticket(2, 20);
    const vivants = tickets(dossier, (pid: number) => pid !== 20);
    assert.deepEqual(vivants.map((t) => t.pid), [10, 30]);
    assert.equal(readdirSync(dossier).length, 2);
  });

  it("donne le banc tout de suite quand personne n'attend, et le libère", async () => {
    const liberer = await prendreBanc({ libelle: "essai", dossier, journal: () => {} });
    assert.equal(tickets(dossier).length, 1);
    liberer();
    assert.equal(tickets(dossier).length, 0);
  });

  it("attend le détenteur vivant puis prend le banc quand il part", async () => {
    // Détenteur : ce processus de test, toujours vivant, arrivé avant (horodatage 1).
    ticket(1, process.pid);
    const messages: string[] = [];
    const attente = prendreBanc({ libelle: "second", dossier, pid: process.pid, sondageMs: 20, journal: (m: string) => messages.push(m) });
    await new Promise((r) => setTimeout(r, 80));
    assert.match(messages[0], /en attente du banc : 1 devant/);
    rmSync(path.join(dossier, `${String(1).padStart(15, "0")}-${process.pid}.json`));
    const liberer = await attente;
    liberer();
  });

  it("sémaphore : 2 places libres puis attente, avec le détenteur dans le message", async () => {
    // Deux détenteurs vivants (ce processus et son parent), arrivés avant.
    ticket(1, process.ppid);
    ticket(2, process.pid);
    const messages: string[] = [];
    const attente = prendreBanc({ libelle: "troisième", dossier, places: 2, sondageMs: 20, journal: (m: string) => messages.push(m) });
    await new Promise((r) => setTimeout(r, 80));
    assert.match(messages[0] ?? "", /en attente du banc : 1 devant, tenu par pid \d+, pid \d+/);
    rmSync(path.join(dossier, `${String(1).padStart(15, "0")}-${process.ppid}.json`));
    (await attente)();
  });

  it("reprend le banc d'un processus mort", async () => {
    ticket(1, 999_999_99);
    const liberer = await prendreBanc({ libelle: "reprise", dossier, sondageMs: 20, journal: () => {} });
    assert.equal(tickets(dossier).length, 1);
    liberer();
  });
});
