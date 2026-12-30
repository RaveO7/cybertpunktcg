import type { Announced, Edition, SpecialFamily } from "@/lib/card-recognition/select-printings";

const EDITIONS: [Edition, RegExp][] = [
  ["alpha", /\balpha\b/],
  ["beta", /\bbeta\b|β/],
  ["retail", /\bretail\b/],
];

// Familles de produit qui partagent le dessin d'une carte de base : le vendeur les nomme dans le titre.
const FAMILIES: [SpecialFamily, RegExp][] = [
  ["boxtoppers", /box[\s-]*topper/],
  ["prerelease", /pre.?release|avant.?premiere/],
];

/** La seule valeur citée par le titre, ou null s'il n'en nomme aucune ou plusieurs (ambiguës). */
function only<T>(named: [T, RegExp][], plain: string): T | null {
  const found = named.filter(([, name]) => name.test(plain));
  return found.length === 1 ? found[0][0] : null;
}

/** Ce que le titre d'une annonce dit du tirage : édition et famille de produit. */
export function announcedPrinting(title: string): Announced {
  const plain = title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return { edition: only(EDITIONS, plain), family: only(FAMILIES, plain) };
}
