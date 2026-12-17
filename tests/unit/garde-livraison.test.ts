import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { decider, estSuppression, lireFusion, lirePush, sourcePoussee, trainEnCours } from "../../scripts/garde-livraison.mjs";

const train = { etat: "verifie", brancheTrain: "livraison/20261217-1", pr: "https://github.com/x/y/pull/230" };
const registre = { arbreVerifie: { train: "2026-12-17T08:00:00Z" }, arbreRapide: { rapide: "2026-12-17T08:00:00Z" } };

describe("garde de livraison : lecture des commandes", () => {
  it("lit un push, sa branche et une suppression", () => {
    const push = lirePush("git push -u origin livraison/20261217-1")!;
    assert.equal(sourcePoussee(push.args), "livraison/20261217-1");
    assert.equal(sourcePoussee(lirePush("git push")!.args), "HEAD");
    assert.equal(sourcePoussee(lirePush("git push origin +HEAD:refs/heads/x")!.args), "HEAD");
    assert.equal(lirePush('git commit -m "puis git push"'), null);
    assert.equal(estSuppression(lirePush("git push origin --delete fix/x")!.args), true);
    assert.equal(estSuppression(lirePush("git push origin :fix/x")!.args), true);
    assert.equal(lirePush("git -C ../autre push")!.dossier, "../autre");
  });

  it("lit une fusion de PR et son commit attendu", () => {
    assert.deepEqual(lireFusion("gh pr merge 230 --merge --delete-branch --match-head-commit abc123"), { numero: 230, sha: "abc123" });
    assert.deepEqual(lireFusion("gh pr merge https://github.com/x/y/pull/230 --squash"), { numero: 230, sha: null });
    assert.equal(lireFusion("gh pr view 230"), null);
  });

  it("ne retient que le train non terminé", () => {
    assert.equal(trainEnCours([{ etat: "termine" }, train]), train);
    assert.equal(trainEnCours([{ etat: "annule" }]), null);
  });
});

describe("garde de livraison : décisions", () => {
  it("refuse le push d'une branche de tâche", () => {
    const d = decider({ type: "push", branche: "fix/x", arbre: "arbreVerifie", train, registre });
    assert.equal(d.ok, false);
    assert.match(!d.ok ? d.message : "", /seul le train pousse/);
  });

  it("accepte le train vérifié, refuse le train modifié après vérification", () => {
    assert.equal(decider({ type: "push", branche: train.brancheTrain, arbre: "arbreVerifie", train, registre }).ok, true);
    assert.equal(decider({ type: "push", branche: train.brancheTrain, arbre: "arbreRapide", train, registre }).ok, false);
    assert.equal(decider({ type: "push", branche: train.brancheTrain, arbre: "inconnu", train, registre }).ok, false);
  });

  it("refuse tout push sans train en cours", () => {
    assert.equal(decider({ type: "push", branche: "livraison/x", arbre: "arbreVerifie", train: null, registre }).ok, false);
  });

  it("ne fusionne que la PR du train, avec un commit vérifié", () => {
    assert.equal(decider({ type: "fusion", numero: 230, sha: "abc", arbre: "arbreVerifie", train, registre }).ok, true);
    assert.equal(decider({ type: "fusion", numero: 231, sha: "abc", arbre: "arbreVerifie", train, registre }).ok, false);
    assert.equal(decider({ type: "fusion", numero: 230, sha: null, arbre: null, train, registre }).ok, false);
    assert.equal(decider({ type: "fusion", numero: 230, sha: "abc", arbre: "arbreRapide", train, registre }).ok, false);
  });
});
