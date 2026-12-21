import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { arretGlobal, decider, pidsVises } from "../../scripts/garde-processus.mjs";

describe("garde processus : arrêts globaux refusés", () => {
  it.each([
    "taskkill /IM node.exe",
    "taskkill /F /IM node.exe",
    "taskkill //F //IM node.exe",
    "taskkill.exe /F /T /IM node.exe",
    'taskkill /F /FI "IMAGENAME eq node.exe"',
    "taskkill /F",
    "Stop-Process -Name node",
    "Stop-Process -Name node -Force",
    "Get-Process node | Stop-Process",
    "Get-Process node | Stop-Process -Force",
    "gps node | Stop-Process -Force",
    "Get-Process -Name node | ForEach-Object { Stop-Process -Id $_.Id }",
    'Get-CimInstance Win32_Process -Filter "Name=\'node.exe\'" | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }',
    "Get-Process node | kill",
    "Stop-Process",
    "pkill node",
    "pkill -f verify.mjs",
    "killall node",
    "ps aux | grep verify | awk '{print $2}' | xargs kill -9",
    "kill -9 $(pgrep -f verify.mjs)",
    "kill -9 -1",
    "wmic process where name='node.exe' delete",
    "wmic process where \"commandline like '%verify%'\" call terminate",
    "echo ok; taskkill /IM node.exe",
    "cd x && pkill node",
  ])("refuse %s", (ligne) => {
    assert.ok(arretGlobal(ligne), ligne);
  });

  it("le message dit d'arrêter seulement ses propres PID", () => {
    assert.match(arretGlobal("taskkill /F /IM node.exe")!, /PID que tu as lancés toi-même/);
  });
});

describe("garde processus : arrêts ciblés permis", () => {
  it.each([
    "taskkill /PID 1234",
    "taskkill /F /T /PID 1234",
    "taskkill //F //PID 1234",
    "Stop-Process -Id 1234",
    "Stop-Process -Id 1234 -Force",
    "Stop-Process 1234",
    "Stop-Process -Id $p.Id -Force",
    "kill 1234",
    "kill -9 1234",
    "git status",
    "node scripts/verify.mjs --train",
    "npx vitest run tests/unit/x.test.ts",
    "tasklist | findstr node",
    "Get-Process node",
    "Get-Process node | Select-Object Id",
  ])("laisse passer %s", (ligne) => {
    assert.equal(arretGlobal(ligne), null, ligne);
  });
});

describe("garde processus : PID d'une vérification d'une autre session", () => {
  const tickets = [
    { pid: 111, libelle: "verify --train", dossier: "C:\\Users\\p\\prog\\app\\.claude\\worktrees\\autre" },
    { pid: 222, libelle: "verify rapide", dossier: "C:\\Users\\p\\prog\\app\\.claude\\worktrees\\moi" },
  ];
  const dossier = "c:/Users/p/prog/app/.claude/worktrees/moi";

  it("extrait les PID littéraux", () => {
    assert.deepEqual(pidsVises("taskkill /F /PID 12 /T"), [12]);
    assert.deepEqual(pidsVises("Stop-Process -Id 5,6 -Force"), [5, 6]);
    assert.deepEqual(pidsVises("kill -9 77"), [77]);
    assert.deepEqual(pidsVises("git status"), []);
  });

  it("refuse l'arrêt d'une vérification d'une autre session", () => {
    for (const ligne of ["taskkill /F /PID 111", "Stop-Process -Id 111 -Force", "kill -9 111"]) {
      const d = decider({ ligne, tickets, dossier });
      assert.equal(d.ok, false, ligne);
      assert.match(d.message ?? "", /autre session/);
    }
  });

  it("permet l'arrêt de sa propre vérification et d'un PID sans ticket", () => {
    assert.equal(decider({ ligne: "taskkill /F /PID 222", tickets, dossier }).ok, true);
    assert.equal(decider({ ligne: "taskkill /F /PID 999", tickets, dossier }).ok, true);
  });

  it("refuse un arrêt global même sans ticket", () => {
    assert.equal(decider({ ligne: "pkill node", tickets: [], dossier }).ok, false);
  });
});
