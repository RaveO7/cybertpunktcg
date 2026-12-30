// Évalue chaque offre Vinted : reconnaît les cartes de sa photo, choisit leur tirage, somme la cote
// Cardmarket et compare au prix demandé — comme l'évaluation Leboncoin, mais en lot sur le corpus local.
//
//   DATABASE_URL="file:./data/collection.db" npx tsx scripts/vinted/evaluate.ts [--limit N]
//
// Lit data/annonces-vinted/index.json et les vignettes, écrit data/annonces-vinted/eval.json.
// Ne touche pas la base (lecture seule du catalogue). Aucun prix inventé : sans cote, l'offre reste « non évaluée ».
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { loadCatalog } from "@/lib/catalog";
import { BLURRY_CARD_NET_URL, decodeBlurryCardNet } from "@/lib/card-recognition/blurry-card-net";
import { decodeFingerprints, FINGERPRINTS_URL } from "@/lib/card-recognition/fingerprints";
import { recognizeCards } from "@/lib/card-recognition/recognize";
import { type Edition, selectPrintings } from "@/lib/card-recognition/select-printings";
import { marketAmount } from "@/lib/cards/sort";

const RACINE = process.cwd();
const DOSSIER = path.join(RACINE, "data", "annonces-vinted");

type Offre = { id: number; titre: string | null; prix: number | null; total: number | null; description?: string };

function editionAnnoncee(texte: string): Edition | null {
  const t = texte.toLowerCase();
  if (/\balpha\b/.test(t)) return "alpha";
  if (/b[êe]ta/.test(t)) return "beta";
  if (/retail|fran[cç]ais|\bfr\b|version fr/.test(t)) return "retail";
  return null;
}

/** Combien de cartes le titre/description annonce (« lot de 70 », « set of 20 ») — pour repérer une cote partielle. */
function quantiteAnnoncee(texte: string): number | null {
  const m = texte.match(/\b(\d{2,4})\s*(cartes?|cards?)\b/i) || texte.match(/\b(?:lot|set)\D{0,12}?(\d{2,4})\b/i);
  return m ? Number(m[1]) : null;
}

const SCELLE = /display|booster\s*box|\bbooster\b|coffret|scell|blister|\bkit\b|bo[iî]te|prerelease|avant[- ]premi|pledge|bundle|sobres|caja/i;
const LOT = /\blots?\b|set of|\bx\s?\d+\b|\d+\s*(cartes?|cards?)/i;

// Éditions spéciales qui partagent le dessin d'une carte de base : le numéro/tampon n'étant pas lu, on se fie
// au titre pour choisir le bon tirage (sinon la cote du tirage courant est prise, souvent fausse).
const TYPES: [RegExp, RegExp][] = [
  [/box\s*topper|boxtopper/i, /boxtoppers/],
  [/pre.?release|avant[- ]?premi/i, /prerelease/],
  [/brawl/i, /brawl/],
  [/\bjudge\b/i, /judge/],
  [/\balpha\b|alpha\s*kit/i, /alpha/],
];

function verdict(prix: number, cote: number): string {
  const r = prix / cote;
  if (r <= 0.9) return "a_prendre";
  if (r <= 1.15) return "marche";
  if (r <= 1.6) return "a_negocier";
  return "trop_cher";
}

async function grise(fichier: string) {
  const { data, info } = await sharp(fichier).grayscale().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: Float32Array.from(data, (v) => v / 255) };
}

async function main() {
  const limite = process.argv.includes("--limit") ? Number(process.argv[process.argv.indexOf("--limit") + 1]) : Infinity;
  const index = JSON.parse(readFileSync(path.join(DOSSIER, "index.json"), "utf8"));
  const offres: Offre[] = index.articles;

  const catalog = await loadCatalog();
  const empreintes = decodeFingerprints(new Uint8Array(readFileSync(path.join(RACINE, "public", FINGERPRINTS_URL))).buffer);
  // On ne garde que les vraies cartes (image présente dans l'index d'empreintes) : écarte produits scellés,
  // « Common Set » et autres lots du catalogue, qui sinon captent la reconnaissance avec des cotes aberrantes.
  const cartesConnues = new Set(empreintes.images.map((image) => image.name));
  const printings = catalog.printings.filter((p) => {
    const nom = p.imagePath?.split("/").pop();
    // Un produit (set complet, booster box…) porte un numéro à 5 chiffres ou plus et le nom d'image d'une carte :
    // il fausserait la cote. On ne garde que les cartes au numéro de carte normal.
    return nom != null && cartesConnues.has(nom) && !/^\d{5,}$/.test(p.collectorNumber);
  });
  // Nom lisible même pour les tirages anglais (localizedName absent) : on reprend le nom français de la même carte.
  const nomParCarte = new Map<string, string>();
  for (const p of printings) if (p.localizedName && !nomParCarte.has(p.cardId)) nomParCarte.set(p.cardId, p.localizedName);
  const parCarte = new Map<string, typeof printings>();
  for (const p of printings) (parCarte.get(p.cardId) ?? parCarte.set(p.cardId, []).get(p.cardId)!).push(p);

  const cote = (p: (typeof printings)[number]) => marketAmount(p) ?? -1;
  /** Choisit le bon tirage de la carte reconnue d'après l'édition nommée dans le titre (box topper, beta…). */
  function raffine(carteId: string, texte: string, defaut: (typeof printings)[number]) {
    const tous = parCarte.get(carteId);
    if (!tous) return defaut;
    const type = TYPES.find(([intitle]) => intitle.test(texte));
    if (!type) return defaut; // carte ordinaire : on garde le choix de selectPrintings
    let pool = tous.filter((p) => type[1].test(p.setCode));
    if (pool.length === 0) return defaut;
    const t = texte.toLowerCase();
    if (/b[êe]ta|β|\bb0?\d/.test(t)) pool = pool.filter((p) => /beta/.test(p.setCode)).length ? pool.filter((p) => /beta/.test(p.setCode)) : pool;
    else if (/retail|fran[cç]|\bfr\b/.test(t)) pool = pool.filter((p) => /retail/.test(p.setCode)).length ? pool.filter((p) => /retail/.test(p.setCode)) : pool;
    const fr = /fran[cç]|\bfr\b/.test(t);
    const langue = pool.filter((p) => p.language === (fr ? "fr" : "en"));
    return (langue.length ? langue : pool).sort((a, b) => cote(b) - cote(a))[0];
  }
  const { artworks } = decodeBlurryCardNet(new Uint8Array(readFileSync(path.join(RACINE, "public", BLURRY_CARD_NET_URL))).buffer);

  const resultats: Record<string, unknown> = {};
  let faits = 0;
  for (const offre of offres) {
    if (faits >= limite) break;
    const vignette = path.join(DOSSIER, "vignettes", `${offre.id}.webp`);
    let evalue: unknown;
    try {
      const texte = `${offre.titre ?? ""} ${offre.description ?? ""}`;
      const { cards } = recognizeCards(await grise(vignette), empreintes, artworks);
      const choisis = selectPrintings(cards, printings, editionAnnoncee(texte));
      const lignes = choisis.map(({ printing: brut, uncertain }) => {
        const printing = raffine(brut.cardId, texte, brut);
        return {
          image: printing.imagePath?.split("/").pop(),
          nom: printing.localizedName ?? nomParCarte.get(printing.cardId) ?? `#${printing.collectorNumber}`,
          numero: printing.collectorNumber,
          set: printing.setName,
          langue: printing.language,
          prix: marketAmount(printing),
          uncertain,
        };
      });
      const cote = lignes.reduce((s, l) => s + (l.prix ?? 0), 0);
      const quantite = quantiteAnnoncee(texte);
      const partiel = LOT.test(texte) && (quantite == null || quantite > lignes.length + 2);
      let v: string;
      if (lignes.length === 0) v = SCELLE.test(texte) ? "scelle" : "non_evaluee";
      else if (cote > 0 && offre.prix != null) v = partiel ? "lot_partiel" : verdict(offre.prix, cote);
      else v = "non_evaluee";
      evalue = {
        reconnues: lignes.length,
        cote: cote || null,
        verdict: v,
        partiel,
        cartes: lignes,
      };
    } catch (erreur) {
      evalue = { verdict: "non_evaluee", erreur: String(erreur) };
    }
    resultats[offre.id] = evalue;
    faits++;
    if (faits % 25 === 0) process.stderr.write(`  ${faits} offres évaluées\n`);
  }

  writeFileSync(path.join(DOSSIER, "eval.json"), JSON.stringify({ genere: new Date().toISOString(), resultats }, null, 1), "utf8");
  const parVerdict: Record<string, number> = {};
  for (const r of Object.values(resultats) as { verdict: string }[]) parVerdict[r.verdict] = (parVerdict[r.verdict] ?? 0) + 1;
  process.stderr.write(`${faits} offres — ${JSON.stringify(parVerdict)}\n`);
}

main().catch((erreur) => {
  process.stderr.write(`${erreur}\n`);
  process.exitCode = 1;
});
