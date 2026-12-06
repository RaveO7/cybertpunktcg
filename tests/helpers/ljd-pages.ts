// Pages LJD simulées (page du jeu et pages de liste) dans la forme du site : données dans le flux RSC
// `self.__next_f.push([1,"…"])`, coupé en morceaux. Listes réelles de tests/fixtures/meta-decks-ljd, sans pseudo.
import { readFileSync } from "node:fs";
import path from "node:path";

export type LjdFixtureDeck = { slug: string; name: string; sections: { name: string; sideboard: boolean; cards: { qty: number; name: string }[] }[] };

export const LJD_DECKS: LjdFixtureDeck[] = JSON.parse(readFileSync(path.join(__dirname, "../fixtures/meta-decks-ljd/decks.json"), "utf8"));

/** Statistiques affichées par le site (espaces insécables du format français compris). */
const LJD_STATS = [
  { label: "Difficulté", value: "Modérée" },
  { label: "Joué par", value: "6,5 %" },
  { label: "Victoires", value: "56,8 %" },
  { label: "Parties", value: "3 034" },
];

export const ljdDeckPath = (slug: string) => `/cardgame/cyberpunk/decklist/meta-classee/${slug}`;

/** Flux RSC en deux morceaux, comme le site (un objet JSON peut y être coupé). */
function page(payload: string) {
  const half = Math.floor(payload.length / 2);
  const push = (chunk: string) => `<script>self.__next_f.push([1,${JSON.stringify(chunk)}])</script>`;
  return `<!DOCTYPE html><html><body><h1>Cyberpunk TCG</h1>${push(payload.slice(0, half))}${push(payload.slice(half))}</body></html>`;
}

export function ljdHomePage(decks: LjdFixtureDeck[], lastReviewed = "2026-11-16") {
  const metas = [
    { slug: "cyberpunk", format: "Méta classée", lastReviewed, decks: decks.map((deck) => ({ name: deck.name, tier: "S", share: "6,5 %" })) },
    { slug: "cyberpunk", format: "Decks de démarrage", lastReviewed, decks: [{ name: "The Heist" }] },
  ];
  const cards = Object.fromEntries(decks.map((deck) => [deck.name, { front: [{ name: "x", image: "$undefined" }], href: ljdDeckPath(deck.slug), stats: LJD_STATS }]));
  return page(`1:["$","$L47",null,{"metas":${JSON.stringify(metas)}}]\n2:["$","$L48",null,{"decks":${JSON.stringify(cards)}}]\n`);
}

export function ljdDeckPage(deck: LjdFixtureDeck) {
  return page(`3:["$","$L50",null,{"title":${JSON.stringify(deck.name)},"sections":${JSON.stringify(deck.sections)}}]\n`);
}
