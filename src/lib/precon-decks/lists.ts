// Decks préconstruits vendus tels quels (starter decks du bloc Welcome to Night City) : 3 Legends + 40 cartes.
// Les listes Beta et Retail sont identiques (seuls le marquage β et les numéros changent) : un deck par produit,
// lu dans le set Retail anglais. Source : https://gamertagmythras.com/blog/cyberpunk-tcg/cyberpunk-tcg-starter-decks-compared
// (les 20 cartes de chaque set en base correspondent exactement à la liste ; total vérifié par tests/db/precon-decks).
// Decks de démo, Alpha kit et kits avant-première : pas de liste publiée (ou pas un deck), non repris ici.

export type PreconList = {
  /** Identifiant stable (clé React, ancre). */
  id: string;
  /** Nom du produit, repris tel quel en jeu (non traduit). */
  name: string;
  setCode: string;
  /** Numéro de collection dans le set → nombre d'exemplaires (Legends : 1). */
  cards: Record<number, number>;
};

export const PRECON_LISTS: PreconList[] = [
  {
    id: "the-heist",
    name: "The Heist",
    setCode: "theheistretailstarterdeck",
    // 1 Viktor Vektor, 11 Jackie Welles, 12 V (Legends).
    cards: { 1: 1, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 2, 11: 1, 12: 1, 13: 3, 14: 3, 15: 2, 16: 2, 17: 2, 18: 2, 19: 3, 20: 2 },
  },
  {
    id: "embracing-power",
    name: "Embracing Power",
    setCode: "embracingpowerretailstarterdeck",
    // 1 Yorinobu Arasaka, 12 Goro Takemura, 13 Saburo Arasaka (Legends).
    cards: { 1: 1, 2: 2, 3: 2, 4: 3, 5: 2, 6: 2, 7: 3, 8: 3, 9: 2, 10: 2, 11: 2, 12: 1, 13: 1, 14: 3, 15: 2, 16: 2, 17: 2, 18: 2, 19: 3, 20: 3 },
  },
];
