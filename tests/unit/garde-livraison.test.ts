import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { decider, destinationPoussee, estPushLarge, estSuppression, lireFusion, lirePush, sourcePoussee, trainEnCours } from "../../scripts/garde-livraison.mjs";

const train = { etat: "verifie", brancheTrain: "livraison/20261217-1", pr: "https://github.com/x/y/pull/230" };
const registre = { arbreVerifie: { train: "2026-12-17T08:00:00Z" }, arbreRapide: { rapide: "2026-12-17T08:00:00Z" } };
const push = (branche: string, arbre: string, extra: { destination?: string | null; large?: boolean; train?: typeof train | null } = {}) =>
  decider({ type: "push", branche, arbre, registre, destination: extra.destination ?? null, large: extra.large ?? false, train: extra.train === undefined ? train : extra.train });

describe("garde de livraison : lecture des commandes", () => {
  it("lit un push, sa branche et une suppression", () => {
    const p = lirePush("git push -u origin livraison/20261217-1")!;
    assert.equal(sourcePoussee(p.args), "livraison/20261217-1");
    assert.equal(sourcePoussee(lirePush("git push")!.args), "HEAD");
    assert.equal(lirePush('git commit -m "puis git push"'), null);
    assert.equal(estSuppression(lirePush("git push origin --delete fix/x")!.args), true);
    assert.equal(estSuppression(lirePush("git push origin :fix/x")!.args), true);
    assert.equal(lirePush("git -C ../autre push")!.dossier, "../autre");
  });

  it("repère un push caché derrière un préfixe ou un sous-shell", () => {
    for (const ligne of [
      'bash -c "git push origin fix/x"',
      "env X=1 git push origin fix/x",
      "& git push origin fix/x",
      "git --no-pager push origin fix/x",
      "(git push origin fix/x)",
      "C:/Program Files/Git/bin/git.exe push origin fix/x",
      "powershell -NoProfile -Command 'git push origin fix/x'",
    ]) {
      assert.equal(sourcePoussee(lirePush(ligne)?.args ?? []), "fix/x", ligne);
    }
  });

  it("lit la destination et les pushs larges", () => {
    assert.equal(destinationPoussee(lirePush("git push origin HEAD:main")!.args), "main");
    assert.equal(destinationPoussee(lirePush("git push origin livraison/x:refs/heads/main")!.args), "main");
    assert.equal(destinationPoussee(lirePush("git push -u origin livraison/x")!.args), "livraison/x");
    assert.equal(destinationPoussee(lirePush("git push")!.args), null);
    for (const ligne of ["git push --all", "git push --mirror", "git push --tags", "git push -f origin x", "git push --force-with-lease origin x", "git push origin +x"]) {
      assert.equal(estPushLarge(lirePush(ligne)!.args), true, ligne);
    }
    assert.equal(estPushLarge(lirePush("git push -u origin x")!.args), false);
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
    const d = push("fix/x", "arbreVerifie");
    assert.equal(d.ok, false);
    assert.match(!d.ok ? d.message : "", /seul le train pousse/);
  });

  it("accepte le train vérifié, refuse le train modifié après vérification", () => {
    assert.equal(push(train.brancheTrain, "arbreVerifie").ok, true);
    assert.equal(push(train.brancheTrain, "arbreVerifie", { destination: train.brancheTrain }).ok, true);
    assert.equal(push(train.brancheTrain, "arbreRapide").ok, false);
    assert.equal(push(train.brancheTrain, "inconnu").ok, false);
  });

  it("refuse le train vérifié poussé ailleurs que sur sa branche, ou en large", () => {
    assert.equal(push(train.brancheTrain, "arbreVerifie", { destination: "main" }).ok, false);
    assert.equal(push(train.brancheTrain, "arbreVerifie", { large: true }).ok, false);
  });

  it("refuse tout push sans train en cours", () => {
    assert.equal(push("livraison/x", "arbreVerifie", { train: null }).ok, false);
  });

  it("ne fusionne que la PR du train, avec un commit vérifié", () => {
    assert.equal(decider({ type: "fusion", numero: 230, sha: "abc", arbre: "arbreVerifie", train, registre }).ok, true);
    assert.equal(decider({ type: "fusion", numero: 231, sha: "abc", arbre: "arbreVerifie", train, registre }).ok, false);
    assert.equal(decider({ type: "fusion", numero: 230, sha: null, arbre: null, train, registre }).ok, false);
    assert.equal(decider({ type: "fusion", numero: 230, sha: "abc", arbre: "arbreRapide", train, registre }).ok, false);
  });
});
