// Chargement des cartes (base locale) et des decks étudiés : le deck du joueur, les decks méta classés
// (tables MetaDeck*) et des variantes construites à partir des cartes existantes.
import { prisma } from "../../src/lib/prisma";
import type { DeckList } from "./engine";
import { isPlayable } from "./recherche/regles";
import type { CardDef, CardType } from "./types";

const TYPES = new Set<CardType>(["Legend", "Unit", "Gear", "Program"]);

export async function loadDefs(): Promise<CardDef[]> {
  const cards = await prisma.card.findMany({ include: { tags: true } });
  const out: CardDef[] = [];
  for (const c of cards) {
    if (!c.cardType || !TYPES.has(c.cardType as CardType)) continue;
    const type = c.cardType as CardType;
    const text = c.rulesText ?? "";
    out.push({
      code: c.code,
      name: c.name,
      type,
      color: c.color ?? "",
      cost: c.cost,
      power: c.power ?? 0,
      ram: c.ram ?? 0,
      sell: Boolean(c.isEddiable),
      tags: c.tags.map((t) => t.tag.toUpperCase()),
      // {Blocker} comme mot-clé de la carte (pas « donne {Blocker} ce tour » ni « attaquer les {Blocker} »).
      blocker: type !== "Gear" && /\{Blocker\}(?! this turn)(?!\.)/.test(text),
      quick: /\{Quick\}/.test(text),
      goSolo: type === "Legend" && c.cost !== null && /\{Go Solo\}/.test(text),
      adrenaline: type === "Unit" && /^\{Adrenaline\}/.test(text),
      text,
      playable: isPlayable(c),
    });
  }
  return out;
}

const LEGEND_LABELS: Record<string, string> = {
  "cb-adam-smasher-ender-of-legends": "Smasher",
  "cb-padre-man-of-the-cross": "Padre",
  "cb-v-streetkid": "V Streetkid",
  "cb-v-corporate-exile": "V Corpo",
  "cb-jackie-welles-mama-s-favorite": "Jackie Mama",
  "cb-jackie-welles-pour-one-out-for-me": "Jackie Pour",
  "cb-muamar-reyes-el-capita-n": "Muamar",
  "cb-river-ward-detective-on-the-hunt": "River",
  "cb-rogue-amendiares-preem-solo": "Rogue",
  "cb-viktor-vektor-sit-down-and-relax": "Viktor",
  "cb-alt-cunningham-soulkiller-architect": "Alt",
  "cb-hanako-arasaka-daughter-of-the-emperor": "Hanako",
  "cb-saburo-arasaka-stubborn-patriarch": "Saburo",
  "cb-judy-a-lvarez-braindance-maestro": "Judy",
  "cb-dexter-deshawn-off-the-grid": "Dexter",
  "cb-dum-dum-maelstrom-triggerman": "Dum Dum",
  "cb-wakako-okada-peace-and-harmony": "Wakako",
};

export function archetypeName(legends: string[]) {
  return legends
    .map((c) => LEGEND_LABELS[c] ?? c.replace(/^cb-/, ""))
    .sort()
    .join(" / ");
}

/** Deck « Adam Smasher / Padre / V » du joueur (lu en prod, lecture seule, le 2026-12-08). */
export const USER_DECK: DeckList = {
  name: "MON DECK Smasher/Padre/V",
  legends: ["cb-v-streetkid", "cb-adam-smasher-ender-of-legends", "cb-padre-man-of-the-cross"],
  cards: expand({
    "cb-meredith-stout-stone-cold-corpo": 3,
    "cb-animals-wrecker": 2,
    "cb-yorinobu-arasaka-steel-dragon": 3,
    "cb-mantis-blades": 3,
    "cb-arasaka-emergency-radioport": 1,
    "cb-satori-sword-of-saburo": 2,
    "cb-industrial-assembly": 3,
    "cb-bonnie-and-clyde": 3,
    "cb-carnage-at-the-colosseum": 3,
    "cb-valentino-street-racer": 2,
    "cb-pepe-najarro-working-doubles": 3,
    "cb-maxtac-av": 2,
    "cb-riot-shield": 2,
    "cb-peace-offering": 2,
    "cb-synapse-burnout": 3,
    "cb-memory-relapse": 3,
  }),
};

export function expand(counts: Record<string, number>): string[] {
  const out: string[] = [];
  for (const [code, n] of Object.entries(counts)) for (let i = 0; i < n; i++) out.push(code);
  return out;
}

export function countsOf(deck: DeckList): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of deck.cards) out[c] = (out[c] ?? 0) + 1;
  return out;
}

export type MetaDeck = DeckList & { archetype: string; appearances: number; bestPlacement: number };

export async function loadMetaDecks(): Promise<MetaDeck[]> {
  const decks = await prisma.metaDeck.findMany({
    include: { cards: { include: { card: true } }, appearances: true },
    orderBy: { appearanceCount: "desc" },
  });
  return decks.map((d, i) => {
    const main = d.cards.filter((c) => !c.sideboard && c.card);
    const legends = main.filter((c) => c.card?.cardType === "Legend").map((c) => c.card?.code as string);
    const cards = expand(Object.fromEntries(main.filter((c) => c.card?.cardType !== "Legend").map((c) => [c.card?.code as string, c.quantity])));
    const archetype = archetypeName(legends);
    const bestPlacement = Math.min(...d.appearances.map((a) => a.placement ?? 99));
    return { name: `${archetype} #${i + 1}`, legends, cards, archetype, appearances: d.appearanceCount, bestPlacement };
  });
}

/** Un représentant par archétype : le plus joué, puis le mieux classé. */
export function representatives(decks: MetaDeck[]): MetaDeck[] {
  const byArch = new Map<string, MetaDeck>();
  for (const d of decks) {
    const cur = byArch.get(d.archetype);
    if (!cur || d.appearances > cur.appearances || (d.appearances === cur.appearances && d.bestPlacement < cur.bestPlacement)) byArch.set(d.archetype, d);
  }
  return [...byArch.values()].map((d) => ({ ...d, name: d.archetype }));
}

export async function closeDb() {
  await prisma.$disconnect();
}
