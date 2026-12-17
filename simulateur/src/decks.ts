// Chargement des cartes et des decks étudiés depuis la base de production (lecture seule, base.ts) : le deck du
// joueur, les decks méta classés (tables MetaDeck*) et des variantes construites à partir des cartes existantes.
import { z } from "zod";
import { fermerBase, lire } from "./base";
import type { DeckList } from "./engine";
import { isPlayable } from "./recherche/regles";
import type { CarteRegles } from "./regles-deck";
import type { CardDef, CardType } from "./types";

const TYPES = ["Legend", "Unit", "Gear", "Program"] as const satisfies readonly CardType[];

const carteSchema = z.object({
  code: z.string(),
  name: z.string(),
  subname: z.string().nullable(),
  cardType: z.enum(TYPES),
  color: z.string().nullable(),
  cost: z.number().int().nullable(),
  power: z.number().int().nullable(),
  ram: z.number().int().nullable(),
  isEddiable: z.boolean().nullable(),
  rulesText: z.string().nullable(),
  legality: z.string().nullable(),
  isActive: z.boolean(),
  tags: z.array(z.string()),
});
type Carte = z.infer<typeof carteSchema>;

let cartes: Promise<Carte[]> | null = null;

/** Cartes de jeu (Legend, Unit, Gear, Program), lues une fois par lancement. */
function lireCartes(): Promise<Carte[]> {
  cartes ??= lire(
    `SELECT c.code, c.name, c.subname, c."cardType", c.color, c.cost, c.power, c.ram, c."isEddiable", c."rulesText", c.legality, c."isActive",
            COALESCE(array_agg(t.tag) FILTER (WHERE t.tag IS NOT NULL), '{}') AS tags
       FROM "Card" c LEFT JOIN "CardTag" t ON t."cardId" = c.id
      WHERE c."cardType" = ANY($1)
      GROUP BY c.id`,
    [TYPES],
  ).then((rows) => z.array(carteSchema).parse(rows));
  return cartes;
}

export async function loadDefs(): Promise<CardDef[]> {
  const out: CardDef[] = [];
  for (const c of await lireCartes()) {
    const type = c.cardType;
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
      tags: c.tags.map((t) => t.toUpperCase()),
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

/** Cartes vues par les règles de construction (libellé de l'app « Nom: Sous-titre », légalité). */
export async function loadCartesRegles(): Promise<Map<string, CarteRegles>> {
  return new Map(
    (await lireCartes()).map((c) => [c.code, { code: c.code, name: c.name, label: c.subname ? `${c.name}: ${c.subname}` : c.name, type: c.cardType, color: c.color ?? "", cost: c.cost, ram: c.ram ?? 0, legality: c.legality }]),
  );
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

const metaSchema = z.object({ id: z.string(), appearanceCount: z.number().int(), best: z.number().int().nullable() });
const ligneSchema = z.object({ deckId: z.string(), quantity: z.number().int(), code: z.string(), cardType: z.string().nullable() });

export async function loadMetaDecks(): Promise<MetaDeck[]> {
  const [decks, lignes] = await Promise.all([
    lire(
      `SELECT d.id, d."appearanceCount", MIN(a.placement) AS best
         FROM "MetaDeck" d LEFT JOIN "MetaDeckAppearance" a ON a."deckId" = d.id
        GROUP BY d.id ORDER BY d."appearanceCount" DESC, d.id`,
    ).then((rows) => z.array(metaSchema).parse(rows)),
    lire(`SELECT mc."deckId", mc.quantity, c.code, c."cardType" FROM "MetaDeckCard" mc JOIN "Card" c ON c.id = mc."cardId" WHERE NOT mc.sideboard`).then((rows) =>
      z.array(ligneSchema).parse(rows),
    ),
  ]);
  const parDeck = new Map<string, typeof lignes>();
  for (const l of lignes) parDeck.set(l.deckId, [...(parDeck.get(l.deckId) ?? []), l]);
  return decks.map((d, i) => {
    const main = parDeck.get(d.id) ?? [];
    const legends = main.filter((c) => c.cardType === "Legend").map((c) => c.code);
    const cards = expand(Object.fromEntries(main.filter((c) => c.cardType !== "Legend").map((c) => [c.code, c.quantity])));
    const archetype = archetypeName(legends);
    return { name: `${archetype} #${i + 1}`, legends, cards, archetype, appearances: d.appearanceCount, bestPlacement: d.best ?? 99 };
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

export const closeDb = fermerBase;
