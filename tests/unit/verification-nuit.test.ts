import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { databaseUrlEffective, estBaseLocale, etapesPreparation } from "../../scripts/nuit-preparation.mjs";

describe("garde de la vérification de nuit", () => {
  it("prend la première DATABASE_URL non vide par ordre de priorité", () => {
    assert.equal(databaseUrlEffective([{}, { DATABASE_URL: "file:./local.db" }, { DATABASE_URL: "postgres://prod" }]), "file:./local.db");
    assert.equal(databaseUrlEffective([{ DATABASE_URL: "" }, undefined, { DATABASE_URL: "file:./a.db" }]), "file:./a.db");
    assert.equal(databaseUrlEffective([{}, {}]), "");
  });

  it("n'accepte que SQLite local", () => {
    assert.equal(estBaseLocale("file:./data/collection.db"), true);
    assert.equal(estBaseLocale("postgresql://user@host/db"), false);
    assert.equal(estBaseLocale(""), false);
  });
});

describe("préparation du worktree de nuit", () => {
  const pret = { worktreeExiste: true, nodeModulesExiste: true, empreinteLock: "a", empreinteNotee: "a", setupFait: true };

  it("ne fait rien quand tout est à jour", () => {
    assert.deepEqual(etapesPreparation(pret), { creer: false, installer: false, setup: false });
  });

  it("crée, installe et prépare au premier passage", () => {
    assert.deepEqual(etapesPreparation({ ...pret, worktreeExiste: false, nodeModulesExiste: false, empreinteLock: "", empreinteNotee: "", setupFait: false }), {
      creer: true,
      installer: true,
      setup: true,
    });
  });

  it("réinstalle et regénère le client quand package-lock.json change", () => {
    assert.deepEqual(etapesPreparation({ ...pret, empreinteLock: "b" }), { creer: false, installer: true, setup: true });
  });

  it("réinstalle si node_modules a disparu", () => {
    assert.equal(etapesPreparation({ ...pret, nodeModulesExiste: false }).installer, true);
  });
});
