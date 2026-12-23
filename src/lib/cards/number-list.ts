import { normalizeText, numberMatches } from "@/lib/cards/search";
import type { PrintingDTO } from "@/lib/types";

/** « 141-158 », « 141 à 158 », « 141 to 158 »… sur une même ligne ; plus de deux numéros à la suite : une liste. */
const DASH_CHAIN = /\d+(?:[^\S\n]*[-–—][^\S\n]*\d+)+/g;
const WORD_RANGE = /(\d+)[^\S\n]+(?:à|a|au|al|bis|to)[^\S\n]+(\d+)/gi;

function numbersOf(chain: string, ranges: [number, number][]): string {
  const numbers = chain.match(/\d+/g)!.map(Number);
  const [from, to] = numbers;
  if (numbers.length > 2 || from >= to) return numbers.join(" ");
  ranges.push([from, to]);
  return " ";
}

/**
 * Tirages désignés par les numéros d'un message (« toutes sauf la 171 170 et 141-158 ») : les autres mots sont ignorés.
 * `unknown` : numéros écrits qui ne correspondent à aucun tirage, à montrer pour ne rien perdre en silence.
 */
export function matchNumberList(text: string, printings: PrintingDTO[]): { ids: Set<string>; unknown: string[] } {
  const ranges: [number, number][] = [];
  const rest = text
    .normalize("NFC")
    .replace(DASH_CHAIN, (chain) => numbersOf(chain, ranges))
    .replace(WORD_RANGE, (chain) => numbersOf(chain, ranges));

  const ids = new Set<string>();
  const unknown: string[] = [];
  const pick = (label: string, matches: (collectorNumber: string) => boolean) => {
    const found = printings.filter(({ collectorNumber }) => matches(collectorNumber));
    if (found.length === 0) unknown.push(label);
    for (const { id } of found) ids.add(id);
  };
  for (const word of new Set(normalizeText(rest).split(" "))) {
    if (/\d/.test(word)) pick(word, (collectorNumber) => numberMatches(collectorNumber, word));
  }
  for (const [from, to] of ranges) {
    pick(`${from}-${to}`, (collectorNumber) => {
      const number = Number(collectorNumber.match(/\d+/)?.[0]);
      return number >= from && number <= to;
    });
  }
  return { ids, unknown };
}
