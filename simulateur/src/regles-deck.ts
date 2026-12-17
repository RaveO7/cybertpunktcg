// Règles de construction d'un deck Cyberpunk TCG, telles que l'app les applique (le simulateur n'importe rien du
// site : à garder alignées sur les règles du jeu). Contrôle d'un deck publié et liste texte importable dans l'app.
import type { CardType } from "./types";

/** `maxCopies` vaut pour le deck et le side réunis ; `sideboard` : exemplaires au plus, sans Legend. */
export const DECK_RULES = { legends: 3, minCards: 40, maxCards: 50, maxCopies: 3, sideboard: 7 } as const;

export function isLegal(card: { legality: string | null }) {
  return card.legality !== "not-legal";
}

/** Ce que les règles regardent d'une carte : libellé « Nom: Sous-titre » de l'app, type, couleur, RAM, légalité. */
export type CarteRegles = { code: string; name: string; label: string; type: CardType; color: string; cost: number | null; ram: number; legality: string | null };

export type Anomalie =
  | { code: "legendes"; nombre: number }
  | { code: "legende-en-double"; nom: string }
  | { code: "taille"; nombre: number }
  | { code: "side"; nombre: number }
  | { code: "exemplaires"; carte: string; nombre: number }
  | { code: "ram"; carte: string; couleur: string; ram: number; plafond: number }
  | { code: "non-legale"; carte: string }
  | { code: "inconnue"; carte: string };

function compter(codes: string[]) {
  const m = new Map<string, number>();
  for (const c of codes) m.set(c, (m.get(c) ?? 0) + 1);
  return m;
}

/** Anomalies d'un deck (Legends + cartes) et de son side ; liste vide = deck conforme. */
export function controlerDeck(legends: string[], cartes: string[], side: string[], ref: Map<string, CarteRegles>): Anomalie[] {
  const out: Anomalie[] = [];
  for (const c of [...legends, ...cartes, ...side]) if (!ref.has(c)) out.push({ code: "inconnue", carte: c });
  if (out.length > 0) return out;
  const get = (c: string) => ref.get(c) as CarteRegles;
  if (legends.length !== DECK_RULES.legends) out.push({ code: "legendes", nombre: legends.length });
  for (const [nom, n] of compter(legends.map((c) => get(c).name))) if (n > 1) out.push({ code: "legende-en-double", nom });
  if (cartes.length < DECK_RULES.minCards || cartes.length > DECK_RULES.maxCards) out.push({ code: "taille", nombre: cartes.length });
  if (side.length > DECK_RULES.sideboard) out.push({ code: "side", nombre: side.length });
  for (const [c, n] of compter([...cartes, ...side])) if (n > DECK_RULES.maxCopies) out.push({ code: "exemplaires", carte: get(c).label, nombre: n });
  for (const c of new Set([...legends, ...cartes, ...side])) if (!isLegal(get(c))) out.push({ code: "non-legale", carte: get(c).label });
  // Plafond de RAM par couleur : somme des RAM des Legends de cette couleur.
  const plafonds = new Map<string, number>();
  for (const l of legends) plafonds.set(get(l).color, (plafonds.get(get(l).color) ?? 0) + get(l).ram);
  for (const c of new Set(cartes)) {
    const d = get(c);
    if (d.color && d.ram > (plafonds.get(d.color) ?? 0)) out.push({ code: "ram", carte: d.label, couleur: d.color, ram: d.ram, plafond: plafonds.get(d.color) ?? 0 });
  }
  return out;
}

const ORDRE_TYPES: CardType[] = ["Legend", "Unit", "Gear", "Program"];

/** Liste texte « 3 Nom: Sous-titre » importable dans l'app : Legends, puis cartes par type et coût, puis « Sideboard: ». */
export function listeTexte(legends: string[], cartes: string[], side: string[], ref: Map<string, CarteRegles>): string {
  const lignes = (codes: string[]) =>
    [...compter(codes)]
      .map(([c, n]) => ({ d: ref.get(c) as CarteRegles, n }))
      .sort((a, b) => ORDRE_TYPES.indexOf(a.d.type) - ORDRE_TYPES.indexOf(b.d.type) || (a.d.cost ?? 99) - (b.d.cost ?? 99) || a.d.label.localeCompare(b.d.label, "en"))
      .map(({ d, n }) => `${n} ${d.label}`)
      .join("\n");
  const principal = lignes([...legends, ...cartes]);
  return side.length === 0 ? principal : `${principal}\n\nSideboard:\n${lignes(side)}`;
}
