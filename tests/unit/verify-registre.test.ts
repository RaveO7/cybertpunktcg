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
import { schemaChangeIsAdditive } from "../../scripts/schema-additif.mjs";
import { choisirMode, selectionnerSpecs, touchesConfig } from "../../scripts/selection-tests.mjs";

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

describe("mode de la vérification train", () => {
  const base = (changes: string[]) => ({ arbre: "abcdef123456", changes });
  const options = { changesDepuisMain: ["a", "b"], completCeJour: true };

  it("reste ciblé sur un schéma additif, avec toute la suite db", () => {
    const mode = choisirMode({ ...options, base: base(["prisma/schema.prisma", "src/lib/x.ts"]), schemaAdditif: true });
    assert.equal(mode.mode, "cible");
    assert.equal(mode.vitestDb, true);
    assert.deepEqual(mode.fichiers, ["prisma/schema.prisma", "src/lib/x.ts"]);
  });

  it("passe en complet si le schéma n'est pas additif, ou si une autre configuration change, ou si prisma/ change ailleurs", () => {
    assert.equal(choisirMode({ ...options, base: base(["prisma/schema.prisma"]), schemaAdditif: false }).mode, "complet");
    assert.equal(choisirMode({ ...options, base: base(["prisma/schema.prisma", "package.json"]), schemaAdditif: true }).mode, "complet");
    assert.equal(choisirMode({ ...options, base: base(["prisma/seed.ts"]), schemaAdditif: true }).mode, "complet");
  });

  it("ne lance pas la suite db quand le schéma n'a pas bougé", () => {
    assert.equal(choisirMode({ ...options, base: base(["src/lib/x.ts"]) }).vitestDb, undefined);
  });
});

describe("schéma Prisma additif", () => {
  const avant = `generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id    String @id @default(cuid())
  email String @unique
  name  String
  posts Post[]
}

model Post {
  id       String @id
  authorId String
  author   User   @relation(fields: [authorId], references: [id])
}
`;

  it("accepte l'ajout d'un modèle", () => {
    assert.equal(schemaChangeIsAdditive(avant, `${avant}\nmodel Tag {\n  id   String @id\n  name String\n}\n`), true);
  });

  it("accepte un champ optionnel, un champ avec défaut, un index et un changement d'alignement", () => {
    const apres = avant.replace("  name  String\n", "  name       String\n  bio        String?\n  score      Int     @default(0)\n  @@index([name])\n");
    assert.equal(schemaChangeIsAdditive(avant, apres), true);
  });

  it("refuse un champ obligatoire sans défaut ou une unicité ajoutée", () => {
    assert.equal(schemaChangeIsAdditive(avant, avant.replace("  name  String\n", "  name  String\n  age   Int\n")), false);
    assert.equal(schemaChangeIsAdditive(avant, avant.replace("  name  String\n", "  name  String\n  pseudo String? @unique\n")), false);
  });

  it("refuse la suppression d'un champ ou d'un modèle", () => {
    assert.equal(schemaChangeIsAdditive(avant, avant.replace("  name  String\n", "")), false);
    assert.equal(schemaChangeIsAdditive(avant, avant.slice(0, avant.indexOf("model Post"))), false);
  });

  it("refuse un changement de type", () => {
    assert.equal(schemaChangeIsAdditive(avant, avant.replace("name  String", "name  Int")), false);
    assert.equal(schemaChangeIsAdditive(avant, avant.replace("name  String", "name  String?")), false);
  });

  it("refuse un renommage de champ ou de modèle", () => {
    assert.equal(schemaChangeIsAdditive(avant, avant.replace("  name  String", "  pseudo String")), false);
    assert.equal(schemaChangeIsAdditive(avant, avant.replaceAll("model Post", "model Article")), false);
  });

  it("refuse un changement du datasource", () => {
    assert.equal(schemaChangeIsAdditive(avant, avant.replace("postgresql", "sqlite")), false);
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
