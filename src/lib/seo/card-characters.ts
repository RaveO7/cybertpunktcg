// Personnages d'une carte, tirés de son nom (« Jackie & V: Chooms to the End » → Jackie, V) : relie les
// différentes versions d'un même personnage, y compris les promos sans texte de règles.

import type { PublicCard } from "@/lib/seo/public-catalog";

/** Personnages d'un nom de carte, ou rien si le nom n'a pas la forme « Personnage: sous-titre ». */
export function cardCharacters(name: string): string[] {
  const colon = name.indexOf(":");
  if (colon === -1) return [];
  return name
    .slice(0, colon)
    .split("&")
    .map((part) => part.trim())
    .filter(Boolean);
}

/** « Jackie » désigne aussi « Jackie Welles » : même nom, ou l'un est le prénom de l'autre. */
function sameCharacter(a: string, b: string) {
  return a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
}

/** Autres cartes partageant un personnage avec `card` (noms anglais, identiques d'une langue à l'autre), dans l'ordre du catalogue. */
export function sameCharacterCards(cards: PublicCard[], card: PublicCard, limit: number): PublicCard[] {
  const characters = cardCharacters(card.englishName);
  if (characters.length === 0) return [];
  return cards
    .filter((other) => other.slug !== card.slug && cardCharacters(other.englishName).some((name) => characters.some((own) => sameCharacter(name, own))))
    .slice(0, limit);
}
