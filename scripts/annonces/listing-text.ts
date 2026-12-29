// Ce que le titre et la description d'une annonce disent des tirages vendus : sert au second tour seulement.
import type { Edition } from "@/lib/card-recognition/select-printings";

export type ListingFacts = {
  edition: Edition | null;
  language: "en" | "fr" | null;
  /** Débuts des codes d'extension nommés (tournois, promos). */
  events: string[];
};

const EDITIONS: [Edition, RegExp][] = [
  ["alpha", /\balpha\b|α/],
  ["beta", /\bbeta\b|β/],
  ["retail", /\bretail\b/],
];
const LANGUAGES: ["en" | "fr", RegExp][] = [
  ["fr", /\b(francais(es?)?|vf|fr)\b/],
  ["en", /\b(anglais(es?)?|english|vo|eng)\b|\((en)\)|- en\b/],
];
const EVENTS: [string, RegExp][] = [
  ["nightcitybrawls", /\bbrawls?\b/],
  ["nightcityshowdowns", /\bshowdowns?\b/],
  ["edgerunneropens", /\bedgerunner opens?\b/],
  ["judgepromos", /\bjudge\b/],
  ["prerelease", /\b(pre-?release|avant-premiere|wtnc ?2026)\b/],
  ["boxtoppers", /\bbox ?toppers?\b/],
];

/** Le seul nommé ; null si aucun ou plusieurs : le texte ne dit alors pas de quelle carte il parle. */
function onlyOne<T>(entries: [T, RegExp][], text: string): T | null {
  const named = entries.filter(([, name]) => name.test(text));
  return named.length === 1 ? named[0][0] : null;
}

/** Le titre l'emporte : une description cite souvent d'autres éditions, ou d'autres annonces du vendeur. */
export function readListingText(title: string, description: string): ListingFacts {
  const [short, long] = [title, `${title}\n${description}`].map((text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
  return {
    edition: onlyOne(EDITIONS, short) ?? onlyOne(EDITIONS, long),
    language: onlyOne(LANGUAGES, short) ?? onlyOne(LANGUAGES, long),
    events: EVENTS.filter(([, name]) => name.test(short)).map(([code]) => code),
  };
}
