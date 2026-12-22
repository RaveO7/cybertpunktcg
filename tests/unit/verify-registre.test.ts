import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import { doitAligner } from "../../scripts/schema-local.mjs";
import { urlAvecAttente } from "../e2e/setup/serveur.mjs";
import {
  aReussi,
  basesTrain,
  lireInstables,
  lireRegistre,
  noterInstables,
  noterReussite,
  retirerInstable,
} from "../../scripts/verify-registre.mjs";
import { choisirMode, selectionnerSpecs, touchesConfig } from "../../scripts/selection-tests.mjs";
import { cleCache, commandeTypecheck, emplacementsCache, optionsCacheLint, purgerAnciens, restaurer, sauver } from "../../scripts/cache-verif.mjs";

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

});

describe("mode d'une vérification train", () => {
  const base = { arbre: "abcdef123456", changes: ["src/lib/x.ts"] };
  const changesDepuisMain = ["src/lib/x.ts", "src/lib/y.ts"];

  it("cible la différence avec la base vérifiée, sans exiger de complet dans la journée", () => {
    const choix = choisirMode({ changesDepuisMain, base });
    assert.equal(choix.mode, "cible");
    assert.deepEqual(choix.fichiers, base.changes);
  });

  it("passe en complet sans base, si la configuration change ou sur demande", () => {
    assert.equal(choisirMode({ changesDepuisMain, base: null }).mode, "complet");
    assert.equal(choisirMode({ changesDepuisMain, base: { ...base, changes: ["package.json"] } }).mode, "complet");
    assert.equal(choisirMode({ changesDepuisMain, base, forcerComplet: true }).mode, "complet");
  });
});

describe("caches du typecheck et du lint", () => {
  it("la clé change avec le lockfile ou le tsconfig, pas avec un contenu identique", () => {
    assert.equal(cleCache(["lock", "tsconfig"]), cleCache(["lock", "tsconfig"]));
    assert.notEqual(cleCache(["lock", "tsconfig"]), cleCache(["lock2", "tsconfig"]));
    assert.notEqual(cleCache(["ab", "c"]), cleCache(["a", "bc"]));
  });

  it("sauve puis restaure un cache d'un dossier à l'autre, et purge les clés périmées", () => {
    const racine = path.join(dossier, "copie");
    mkdirSync(racine);
    writeFileSync(path.join(racine, "package-lock.json"), "v1");
    writeFileSync(path.join(racine, "tsconfig.json"), "{}");
    const commun = path.join(dossier, "claude-verify");
    const cache = emplacementsCache(racine, commun);
    assert.equal(restaurer(cache.tsc), false);
    mkdirSync(path.dirname(cache.tsc.local), { recursive: true });
    writeFileSync(cache.tsc.local, "infos");
    assert.equal(sauver(cache.tsc), true);
    rmSync(cache.tsc.local);
    assert.equal(restaurer(cache.tsc), true);
    assert.equal(readFileSync(cache.tsc.local, "utf8"), "infos");

    writeFileSync(path.join(commun, "tsc-ancienne.tsbuildinfo"), "x");
    writeFileSync(path.join(commun, "registre.json"), "{}");
    purgerAnciens(commun, cache);
    assert.deepEqual(readdirSync(commun).sort(), ["registre.json", path.basename(cache.tsc.commun)].sort());
  });

  it("les commandes utilisent le cache incrémental et la stratégie par contenu", () => {
    const cache = emplacementsCache(dossier, path.join(dossier, "v"));
    assert.match(commandeTypecheck(cache), /--incremental --tsBuildInfoFile ".*verify-tsc\.tsbuildinfo"/);
    assert.match(optionsCacheLint(cache), /--cache --cache-strategy content --cache-location ".*verify-eslint\.cache"/);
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
