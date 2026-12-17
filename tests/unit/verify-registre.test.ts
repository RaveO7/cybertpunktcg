import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import { doitAligner } from "../../scripts/schema-local.mjs";
import { urlAvecAttente } from "../e2e/setup/serveur.mjs";
import {
  aReussi,
  basesTrain,
  completCeJour,
  lireInstables,
  lireRegistre,
  noterInstables,
  noterReussite,
  retirerInstable,
} from "../../scripts/verify-registre.mjs";
import { selectionnerSpecs, touchesConfig } from "../../scripts/selection-tests.mjs";

let dossier: string;
beforeEach(() => {
  dossier = mkdtempSync(path.join(os.tmpdir(), "registre-test-"));
});
afterEach(() => rmSync(dossier, { recursive: true, force: true }));

describe("registre des vérifications", () => {
  it("une réussite train vaut pour le niveau rapide, pas l'inverse", () => {
    noterReussite(dossier, "arbreA", "rapide");
    noterReussite(dossier, "arbreB", "train", { mode: "complet" });
    const registre = lireRegistre(dossier);
    assert.equal(aReussi(registre, "arbreA", "rapide"), true);
    assert.equal(aReussi(registre, "arbreA", "train"), false);
    assert.equal(aReussi(registre, "arbreB", "rapide"), true);
    assert.equal(aReussi(registre, "arbreC", "rapide"), false);
  });

  it("liste les bases train de la plus récente à la plus ancienne", async () => {
    noterReussite(dossier, "ancien", "train", { mode: "complet" });
    await new Promise((r) => setTimeout(r, 5));
    noterReussite(dossier, "recent", "train", { mode: "cible" });
    noterReussite(dossier, "rapideSeul", "rapide");
    assert.deepEqual(basesTrain(lireRegistre(dossier)), ["recent", "ancien"]);
  });

  it("sait si une vérification complète a eu lieu ce jour", () => {
    noterReussite(dossier, "cible", "train", { mode: "cible" });
    assert.equal(completCeJour(lireRegistre(dossier)), false);
    noterReussite(dossier, "complet", "train", { mode: "complet" });
    assert.equal(completCeJour(lireRegistre(dossier)), true);
    const demain = new Date(Date.now() + 86_400_000);
    assert.equal(completCeJour(lireRegistre(dossier), demain), false);
  });
});

describe("tests instables", () => {
  it("compte les occurrences et retire un test corrigé", () => {
    noterInstables(dossier, [{ test: "decks › supprimé ne revient pas", fichier: "tests/e2e/decks.spec.ts" }]);
    noterInstables(dossier, [{ test: "decks › supprimé ne revient pas", fichier: "tests/e2e/decks.spec.ts" }]);
    assert.equal(lireInstables(dossier)[0].occurrences, 2);
    assert.equal(retirerInstable(dossier, "supprimé"), 1);
    assert.deepEqual(lireInstables(dossier), []);
  });
});

describe("sélection des tests", () => {
  const specs = ["decks", "deck-view", "sweep", "collection", "offline-sync", "layout-shift", "theme", "a11y", "session"];

  it("choisit les specs d'après les chemins modifiés", () => {
    assert.deepEqual(selectionnerSpecs(["src/components/decks/DeckEditor.tsx"], specs), ["deck-view", "decks", "sweep"]);
    assert.deepEqual(selectionnerSpecs(["scripts/verify.mjs"], specs), []);
    assert.deepEqual(selectionnerSpecs(["tests/e2e/theme.spec.ts"], specs), ["theme"]);
  });

  it("repère une différence qui touche la configuration", () => {
    assert.equal(touchesConfig(["package.json"]), true);
    assert.equal(touchesConfig(["prisma/schema.prisma"]), true);
    assert.equal(touchesConfig(["src/lib/deck-rules.ts"]), false);
  });
});

describe("base locale de la vérification", () => {
  it("aligne le schéma seulement sur un SQLite local dont l'empreinte a changé", () => {
    assert.equal(doitAligner({ empreinteSchema: "a", empreinteAppliquee: "b", databaseUrl: "file:./data/x.db" }), true);
    assert.equal(doitAligner({ empreinteSchema: "a", empreinteAppliquee: "a", databaseUrl: "file:./data/x.db" }), false);
    assert.equal(doitAligner({ empreinteSchema: "a", empreinteAppliquee: "b", databaseUrl: "postgres://h/db" }), false);
  });

  it("fait attendre le verrou SQLite sans doubler le paramètre", () => {
    assert.equal(urlAvecAttente("file:./x.db"), "file:./x.db?socket_timeout=20");
    assert.equal(urlAvecAttente("file:./x.db?a=1"), "file:./x.db?a=1&socket_timeout=20");
    assert.equal(urlAvecAttente("file:./x.db?socket_timeout=5"), "file:./x.db?socket_timeout=5");
  });
});
