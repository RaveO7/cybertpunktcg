// Construit l'extension de navigateur (extension/) dans extension/dist, à charger telle quelle dans Chrome ou Edge.
// Usage : npm run extension [-- --site=http://localhost:3000]
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import sharp from "sharp";
import { buildManifest, ICON_SIZES } from "../extension/manifest";

const PRODUCTION = "https://cybertpunktcg.vercel.app";
const root = path.resolve(__dirname, "..");
const source = path.join(root, "extension");
const output = path.join(source, "dist");

async function main() {
  const option = process.argv.find((arg) => arg.startsWith("--site="));
  const site = new URL(option?.slice("--site=".length) ?? PRODUCTION).origin;

  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  await Promise.all([
    build({
      entryPoints: ["background", "content", "popup"].map((name) => path.join(source, "src", `${name}.ts`)),
      outdir: output,
      bundle: true,
      format: "iife",
      target: "chrome120",
      // Alias « @/ » du projet.
      tsconfig: path.join(root, "tsconfig.json"),
      define: { SITE_ORIGIN: JSON.stringify(site) },
      logLevel: "warning",
    }),
    writeFile(path.join(output, "manifest.json"), JSON.stringify(buildManifest(site), null, 2)),
    cp(path.join(source, "popup.html"), path.join(output, "popup.html")),
    cp(path.join(source, "_locales"), path.join(output, "_locales"), { recursive: true }),
    ...ICON_SIZES.map((size) => sharp(path.join(root, "public/icons/icon-512.png")).resize(size, size).png().toFile(path.join(output, `icon-${size}.png`))),
  ]);
  console.log(`Extension construite pour ${site} : ${output}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
