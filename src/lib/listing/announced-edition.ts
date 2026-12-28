import type { Edition } from "@/lib/card-recognition/select-printings";

const EDITIONS: [Edition, RegExp][] = [
  ["alpha", /\balpha\b/],
  ["beta", /\bbeta\b|β/],
  ["retail", /\bretail\b/],
];

/** Édition des cartes d'après le titre d'une annonce ; null s'il n'en nomme aucune, ou plusieurs. */
export function announcedEdition(title: string): Edition | null {
  const plain = title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const named = EDITIONS.filter(([, name]) => name.test(plain));
  return named.length === 1 ? named[0][0] : null;
}
