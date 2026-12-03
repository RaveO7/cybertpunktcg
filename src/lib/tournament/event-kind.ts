// Type d'événement d'un tournoi (Night City Brawl, Showdown, avant-première…), déduit de son nom : les
// sources ne le donnent pas, mais les boutiques reprennent le nom du programme officiel (relevé du
// 2026-12-03 : 64 % de « Brawl », 10 % de « Showdown », 1 % d'avant-premières, quelques dizaines de
// Gauntlet, ligues et parties Casual).

export const EVENT_KINDS = ["brawl", "showdown", "prerelease", "gauntlet", "league", "casual"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Mots du nom (en minuscules) qui désignent chaque type. */
const KEYWORDS: Record<EventKind, string[]> = {
  brawl: ["brawl"],
  showdown: ["showdown"],
  prerelease: ["prerelease", "pre-release", "pre release", "avant-première", "avant-premiere"],
  gauntlet: ["gauntlet"],
  // « liga » / « lega » en mot entier seulement : « Mulligan » contient « liga », « Legacy » « lega ».
  league: ["league", "ligue", " liga", "liga ", " lega ", "tappa lega", "di lega"],
  casual: ["casual"],
};

export function nameMatchesKind(name: string, kind: EventKind) {
  const lower = name.toLowerCase();
  return KEYWORDS[kind].some((keyword) => lower.includes(keyword));
}

const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * Écritures à chercher en base : `contains` respecte la casse sous Postgres (pas d'option insensible
 * sous SQLite), d'où les variantes courantes — minuscules, majuscule initiale, chaque mot, capitales.
 */
export function kindNameVariants(kind: EventKind) {
  return [
    ...new Set(
      KEYWORDS[kind].flatMap((keyword) => [
        keyword,
        capitalize(keyword),
        keyword.replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, letter: string) => sep + letter.toUpperCase()),
        keyword.toUpperCase(),
      ]),
    ),
  ];
}
