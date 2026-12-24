import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import AdmZip from "adm-zip";
import { describe, expect, it } from "vitest";
import { zipDirectory } from "../../scripts/zip-dir";

describe("zipDirectory", () => {
  it("place les fichiers du dossier à la racine de l'archive, sous-dossiers compris", async () => {
    const source = await mkdtemp(path.join(tmpdir(), "zip-src-"));
    const out = path.join(await mkdtemp(path.join(tmpdir(), "zip-out-")), "extension.zip");
    try {
      await writeFile(path.join(source, "manifest.json"), "{}");
      await mkdir(path.join(source, "_locales", "fr"), { recursive: true });
      await writeFile(path.join(source, "_locales", "fr", "messages.json"), "{}");

      zipDirectory(source, out);

      const names = new AdmZip(out).getEntries().map((entry) => entry.entryName);
      // Chrome charge le dossier décompressé : manifest.json doit être à la racine, pas dans un sous-dossier.
      expect(names).toContain("manifest.json");
      expect(names).toContain("_locales/fr/messages.json");
    } finally {
      await rm(source, { recursive: true, force: true });
      await rm(path.dirname(out), { recursive: true, force: true });
    }
  });
});
