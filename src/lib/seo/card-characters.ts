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

/** Types de cartes qui représentent un personnage (« Satori: Sword of Saburo » est un Équipement, pas un personnage). */
const CHARACTER_CARD_TYPES = new Set(["Legend", "Unit"]);

/** Personnages représentés par une carte, tels qu'écrits sur son nom anglais (Légendes et Unités seulement). */
export function characterCardNames(card: PublicCard): string[] {
  return card.cardType && CHARACTER_CARD_TYPES.has(card.cardType) ? cardCharacters(card.englishName) : [];
}

/**
 * Nom canonique de chaque personnage du catalogue : la variante la plus complète (« Jackie » → « Jackie
 * Welles »), pour qu'un personnage n'ait qu'une page quel que soit le nom porté par ses cartes.
 */
export function canonicalCharacterNames(cards: PublicCard[]): Map<string, string> {
  const names = [...new Set(cards.flatMap(characterCardNames))];
  return new Map(
    names.map((name) => [
      name,
      names.filter((other) => sameCharacter(name, other)).reduce((best, other) => (other.length > best.length || (other.length === best.length && other < best) ? other : best)),
    ]),
  );
}

/** Autres cartes partageant un personnage avec `card` (noms anglais, identiques d'une langue à l'autre), dans l'ordre du catalogue. */
export function sameCharacterCards(cards: PublicCard[], card: PublicCard, limit: number): PublicCard[] {
  const characters = cardCharacters(card.englishName);
  if (characters.length === 0) return [];
  return cards
    .filter((other) => other.slug !== card.slug && cardCharacters(other.englishName).some((name) => characters.some((own) => sameCharacter(name, own))))
    .slice(0, limit);
}
