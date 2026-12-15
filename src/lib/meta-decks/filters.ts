// Filtres de l'onglet Méta : couleurs des Legends (« rouge, rouge, jaune ») et Legend précise (par nom,
// toutes ses versions confondues). Fonctions pures, partagées par la lecture serveur et les decks préconstruits.

/** Couleurs du jeu, dans l'ordre d'affichage ; la lettre sert de clé dans l'URL (`colors=rry`). */
export const DECK_COLORS = [
  { color: "Red", letter: "r" },
  { color: "Blue", letter: "b" },
  { color: "Green", letter: "g" },
  { color: "Yellow", letter: "y" },
] as const;

export type DeckColor = (typeof DECK_COLORS)[number]["color"];

export type MetaFilter = { colors: string | null; legend: string | null };

type LegendLike = { name: string; color: string | null };

/** Clé de la combinaison de couleurs des Legends, lettres triées dans l'ordre du jeu (« rry ») ; vide si une couleur est inconnue. */
export function colorKey(legends: LegendLike[]) {
  const ranks = legends.map((legend) => DECK_COLORS.findIndex(({ color }) => color.toLowerCase() === legend.color?.toLowerCase()));
  if (ranks.some((rank) => rank < 0)) return "";
  return ranks
    .sort((a, b) => a - b)
    .map((rank) => DECK_COLORS[rank].letter)
    .join("");
}

/** Couleurs d'une clé (« rry » → red, red, yellow). */
export function keyColors(key: string): DeckColor[] {
  return [...key].flatMap((letter) => DECK_COLORS.filter((entry) => entry.letter === letter).map(({ color }) => color));
}

export function matchesMetaFilter(legends: LegendLike[], filter: MetaFilter) {
  if (filter.colors && colorKey(legends) !== filter.colors) return false;
  if (filter.legend && !legends.some((legend) => legend.name === filter.legend)) return false;
  return true;
}

export type MetaFacets = {
  /** Combinaisons de couleurs présentes, la plus fréquente d'abord. */
  colors: { key: string; count: number }[];
  /** Legends présentes, par nom. */
  legends: { name: string; count: number }[];
};

/** Choix proposés par les filtres, comptés sur tous les decks (sans tenir compte du filtre en cours). */
export function metaFacets(decks: LegendLike[][]): MetaFacets {
  const colors = new Map<string, number>();
  const legends = new Map<string, number>();
  for (const deck of decks) {
    const key = colorKey(deck);
    if (key) colors.set(key, (colors.get(key) ?? 0) + 1);
    for (const name of new Set(deck.map((legend) => legend.name))) legends.set(name, (legends.get(name) ?? 0) + 1);
  }
  return {
    colors: [...colors].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)),
    legends: [...legends].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
