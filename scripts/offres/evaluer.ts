// Cote chaque annonce retenue et la compare aux autres : data/offres/evaluations.json.
//
//   DATABASE_URL="file:./data/collection.db" npx tsx scripts/offres/evaluer.ts
//
// Le titre désigne la carte ou le produit ; la photo complète (reconnaitre.ts). Cotes Cardmarket de la base locale,
// lue sans rien y écrire. Aucun prix inventé : sans carte sûre, l'annonce reste « à vérifier » ou « sans cote ».
import { writeFileSync } from "node:fs";
import type { CardMatch } from "@/lib/card-recognition/recognize";
import { isCard, loadProducts, type Prices, pricesDate, type Product } from "./catalogue";
import { EVALUATIONS, type Listing, readFullAnalysis, readListings, readRecognized } from "./donnees";
import { alerts, copies, lotSize, matchCard, matchSealed, plain, saysSealed, toldRarity } from "./texte";

type Confidence = "sure" | "probable" | "incertaine";
type Line = { product: Product; quantity: number };
type Evaluation = {
  lignes: Line[];
  confiance: Confidence;
  /** Seule une partie du lot se voit sur la photo : la cote est un minimum. */
  partielle: boolean;
  cartes: number | null;
  boosters: number | null;
};

/** Au-dessus, la photo désigne la carte sans hésiter. */
const CLEAR_PHOTO = 0.8;
/** Une bonne affaire de plus de 4 fois la cote inverse cache le plus souvent une erreur de carte ou une copie. */
const TOO_GOOD = 0.25;

function printingOnPhoto(matches: CardMatch[], byImage: Map<string, Product>, allowed: Product[] | null, title: string): { product: Product; clear: boolean } | null {
  const best = [...matches].sort((a, b) => b.similarity - a.similarity)[0];
  const seen = best && byImage.get(best.image);
  if (!seen) return null;
  const rarity = toldRarity(title);
  const all = matches.flatMap(({ image, similarity }) => {
    const product = byImage.get(image);
    return product && (!allowed || allowed.includes(product)) ? [{ product, similarity }] : [];
  });
  const told = all.filter(({ product }) => rarity?.test(product.rarity ?? ""));
  const versions = told.length > 0 ? told : all;
  if (versions.length === 0) return null;
  const top = Math.max(...versions.map(({ similarity }) => similarity));
  // Photo trop petite pour lire le numéro : à ressemblance égale, l'édition du titre, le tirage le plus courant, puis le moins cher.
  const beta = /\bbeta\b/.test(plain(title));
  const rank = ({ product }: { product: Product }) => (product.setCode.includes("beta") === beta ? 0 : 10) + (product.setCode.startsWith("welcometonightcity") ? 0 : 1);
  const close = versions.filter(({ similarity }) => similarity >= 0.92 * top).sort((a, b) => rank(a) - rank(b) || (a.product.prices.trend ?? 0) - (b.product.prices.trend ?? 0));
  const amounts = close.map(({ product }) => product.prices.trend ?? 0);
  const spread = Math.max(...amounts) - Math.min(...amounts);
  return { product: close[0].product, clear: top >= CLEAR_PHOTO && spread <= Math.max(1, 0.3 * Math.max(...amounts)) };
}

function evaluateSealed(listing: Listing, products: Product[]): Evaluation {
  const found = matchSealed(listing.type.split(":")[1], listing.titre, listing.description, products);
  if (!found) return { lignes: [], confiance: "incertaine", partielle: false, cartes: null, boosters: null };
  return { lignes: [{ product: found.product, quantity: found.quantity }], confiance: !found.sure ? "incertaine" : found.fromTitle ? "sure" : "probable", partielle: false, cartes: null, boosters: found.boosters };
}

function evaluateCards(listing: Listing, products: Product[], byImage: Map<string, Product>, photo: CardMatch[][]): Evaluation {
  const { candidates, sure } = matchCard(listing.titre, products);
  const count = copies(listing.titre);
  const size = lotSize(listing.titre, listing.description);
  // Un lot qui ne nomme qu'une carte en plusieurs exemplaires se cote comme cette carte.
  const single = candidates.length > 0 && (listing.type !== "lot" || (sure && (size ?? 0) <= 4));
  if (single) {
    const base = { partielle: false, cartes: count, boosters: null };
    if (sure) return { ...base, lignes: [{ product: candidates[0], quantity: count }], confiance: "sure" };
    const seen = photo.map((matches) => printingOnPhoto(matches, byImage, candidates, listing.titre)).find((found) => found !== null);
    // Sans photo qui tranche, le tirage le moins cher : la cote reste prudente.
    return seen ? { ...base, lignes: [{ product: seen.product, quantity: count }], confiance: seen.clear ? "probable" : "incertaine" } : { ...base, lignes: [{ product: candidates.find(({ prices }) => prices.trend !== null) ?? candidates[0], quantity: count }], confiance: "incertaine" };
  }
  const analysed = readFullAnalysis(listing.cle)?.flatMap((image) => byImage.get(image) ?? []);
  const seen = photo.flatMap((matches) => printingOnPhoto(matches, byImage, null, listing.titre) ?? []);
  // « Set épique » : la photo confond parfois une carte avec sa version Iconic, le titre tranche.
  const rarity = toldRarity(listing.titre);
  const sameButTold = (product: Product) =>
    !rarity || rarity.test(product.rarity ?? "") ? product : (products.find((other) => other.name === product.name && other.subname === product.subname && other.setCode === product.setCode && rarity.test(other.rarity ?? "") && (other.prices.trend ?? 0) < (product.prices.trend ?? 0)) ?? product);
  const found = (analysed?.length ? analysed : seen.map(({ product }) => product)).map(sameButTold);
  const lines = new Map<string, Line>();
  for (const product of found) lines.set(product.id, { product, quantity: (lines.get(product.id)?.quantity ?? 0) + 1 });
  const clear = analysed?.length ? true : seen.length > 0 && seen.every((card) => card.clear);
  const partial = listing.type === "lot" && (size === null || size > found.length);
  return { lignes: [...lines.values()].sort((a, b) => (b.product.prices.trend ?? 0) - (a.product.prices.trend ?? 0)), confiance: clear ? "probable" : "incertaine", partielle: partial, cartes: listing.type === "lot" ? (size ?? (found.length || null)) : found.length || null, boosters: null };
}

const sum = (lines: Line[], kind: keyof Prices) => {
  const amounts = lines.map(({ product, quantity }) => (product.prices[kind] ?? product.prices.trend ?? 0) * quantity);
  const total = amounts.reduce((a, b) => a + b, 0);
  return total > 0 ? Math.round(100 * total) / 100 : null;
};

function verdict(ratio: number | null, evaluation: Evaluation, flags: string[]): string {
  if (flags.includes("non_officielle") || ratio === null) return "sans_cote";
  if (ratio < TOO_GOOD || (ratio <= 1 && (evaluation.confiance === "incertaine" || flags.includes("a_l_unite") || flags.includes("scelle_non_dit")))) return "a_verifier";
  if (evaluation.partielle && ratio > 1) return "lot_partiel";
  if (ratio <= 0.8) return "affaire";
  if (ratio <= 1) return "bon_prix";
  if (ratio <= 1.25) return "marche";
  return ratio <= 2 ? "negocier" : "cher";
}

async function main() {
  const products = await loadProducts();
  const cards = products.filter(isCard);
  const byImage = new Map(cards.flatMap((card) => (card.image ? [[card.image, card] as const] : [])));
  const recognized = readRecognized();
  const evaluated = readListings().annonces.map((listing) => {
    const flags = alerts(listing.titre, listing.description);
    if (listing.type.startsWith("scelle") && !saysSealed(listing.titre, listing.description)) flags.push("scelle_non_dit");
    const evaluation = listing.type.startsWith("scelle") ? evaluateSealed(listing, products) : listing.type === "accessoire" ? { lignes: [], confiance: "incertaine" as const, partielle: false, cartes: null, boosters: null } : evaluateCards(listing, products, byImage, recognized.get(listing.cle) ?? []);
    const asked = listing.total ?? listing.prix;
    const cote = flags.includes("non_officielle") ? null : sum(evaluation.lignes, "trend");
    return { listing, evaluation, flags, asked, cote, unit: evaluation.lignes.length === 1 && !evaluation.partielle ? evaluation.lignes[0] : null };
  });

  // Mêmes article et tirage ailleurs : prix à l'unité, seulement là où l'article est identifié.
  const offers = new Map<string, { cle: string; unit: number }[]>();
  for (const { listing, evaluation, flags, asked, unit } of evaluated) {
    if (!unit || evaluation.confiance === "incertaine" || flags.some((flag) => flag !== "echange" && flag !== "a_l_unite")) continue;
    offers.set(unit.product.id, [...(offers.get(unit.product.id) ?? []), { cle: listing.cle, unit: asked / unit.quantity }]);
  }

  const results = evaluated.map(({ listing, evaluation, flags, asked, cote, unit }) => {
    const others = unit ? (offers.get(unit.product.id) ?? []).filter(({ cle }) => cle !== listing.cle).sort((a, b) => a.unit - b.unit) : [];
    return {
      cle: listing.cle,
      cote,
      bas: cote === null ? null : sum(evaluation.lignes, "low"),
      moyenne30: cote === null ? null : sum(evaluation.lignes, "avg30"),
      verdict: verdict(cote === null ? null : asked / cote, evaluation, flags),
      confiance: evaluation.confiance,
      partielle: evaluation.partielle,
      cartes: evaluation.cartes,
      boosters: evaluation.boosters,
      alertes: flags,
      lignes: evaluation.lignes.map(({ product, quantity }) => ({
        nom: product.localizedName ?? [product.name, product.subname].filter(Boolean).join(" — "),
        anglais: [product.name, product.subname].filter(Boolean).join(" "),
        numero: isCard(product) ? product.number : null,
        extension: product.set,
        langue: product.language,
        rarete: product.rarity,
        prix: product.prices.trend,
        quantite: quantity,
      })),
      ailleurs: { nombre: others.length, moins_chers: others.slice(0, 3).map(({ cle, unit: amount }) => ({ cle, prix: Math.round(100 * amount) / 100 })) },
    };
  });
  writeFileSync(EVALUATIONS, JSON.stringify({ prix_du: await pricesDate(), annonces: results }, null, 1));
  const counts: Record<string, number> = {};
  for (const { verdict: code } of results) counts[code] = (counts[code] ?? 0) + 1;
  console.error(`${results.length} annonces : ${JSON.stringify(counts)}`);
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
