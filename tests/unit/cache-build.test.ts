import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleCache, menage, restaurerCache, sauvegarderCache, tailleDossier } from "../../scripts/cache-build.mjs";

const base = { versionNext: "16.4.6", lockfile: "{}", versionNode: "v20.19.6", plateforme: "win32-x64" };

describe("cleCache", () => {
  it("est stable pour les mêmes entrées", () => {
    expect(cleCache(base)).toBe(cleCache({ ...base }));
  });

  it.each([
    ["version de Next", { versionNext: "16.5.0" }],
    ["lockfile", { lockfile: '{"a":1}' }],
    ["version de Node", { versionNode: "v22.0.0" }],
    ["plateforme", { plateforme: "linux-x64" }],
  ])("change avec la %s", (_nom, changement) => {
    expect(cleCache({ ...base, ...changement })).not.toBe(cleCache(base));
  });
});

describe("cache partagé", () => {
  let racine: string;
  let projet: string;
  const options = () => ({ racineCommune: path.join(racine, "commun"), dossierProjet: projet, distDir: ".next-test" });

  beforeEach(() => {
    racine = mkdtempSync(path.join(tmpdir(), "cache-build-"));
    projet = path.join(racine, "projet");
    mkdirSync(path.join(projet, "node_modules/next"), { recursive: true });
    writeFileSync(path.join(projet, "node_modules/next/package.json"), '{"version":"16.4.6"}');
    writeFileSync(path.join(projet, "package-lock.json"), "{}");
  });
  afterEach(() => rmSync(racine, { recursive: true, force: true }));

  it("sauvegarde puis restaure dans un autre dossier", () => {
    mkdirSync(path.join(projet, ".next-test/cache/turbopack"), { recursive: true });
    writeFileSync(path.join(projet, ".next-test/cache/turbopack/a.bin"), "données");
    expect(sauvegarderCache(options())).toContain("sauvegardé");
    rmSync(path.join(projet, ".next-test"), { recursive: true });
    expect(restaurerCache(options())).toContain("restauré");
    expect(readFileSync(path.join(projet, ".next-test/cache/turbopack/a.bin"), "utf8")).toBe("données");
  });

  it("ne lit pas le cache d'une autre version et le supprime", () => {
    mkdirSync(path.join(projet, ".next-test/cache"), { recursive: true });
    writeFileSync(path.join(projet, ".next-test/cache/a.bin"), "x");
    sauvegarderCache(options());
    rmSync(path.join(projet, ".next-test"), { recursive: true });
    writeFileSync(path.join(projet, "package-lock.json"), '{"change":true}');
    expect(restaurerCache(options())).toContain("aucun");
    expect(existsSync(path.join(projet, ".next-test/cache"))).toBe(false);
  });

  it("ne plante pas quand le projet est illisible", () => {
    rmSync(path.join(projet, "package-lock.json"));
    expect(restaurerCache(options())).toContain("impossible");
    expect(sauvegarderCache(options())).toContain("rien");
  });

  it("menage garde seulement la clé courante", () => {
    mkdirSync(path.join(racine, "commun/ancienne"), { recursive: true });
    mkdirSync(path.join(racine, "commun/courante"), { recursive: true });
    writeFileSync(path.join(racine, "commun/courante/f"), "12345");
    menage(path.join(racine, "commun"), "courante");
    expect(existsSync(path.join(racine, "commun/ancienne"))).toBe(false);
    expect(tailleDossier(path.join(racine, "commun/courante"))).toBe(5);
  });
});
