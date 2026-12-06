// Analyse des pages « Méta classée » de lesjoueursdudimanche.fr (cf. specs/decks/meta). Les données sont lues
// dans le flux React Server Components embarqué dans la page (`self.__next_f.push([1,"…"])`) : le classement
// des trios sur la page du jeu, la liste de chaque deck sur sa page. Aucun pseudo de joueur n'est extrait.

import { z } from "zod";
import type { MetaDeckStats, ParsedMetaDeck } from "./parse";
import type { SourceResult } from "./source";

export const LJD_SITE = "https://www.lesjoueursdudimanche.fr";
export const LJD_GAME_PATH = "/cardgame/cyberpunk";
/** Format de la page du jeu repris comme classement (les « Decks de démarrage » sont déjà dans l'application). */
const RANKED_FORMAT = "Méta classée";
const DECKLIST_PATH = /^\/cardgame\/cyberpunk\/decklist\/meta-classee\/[a-z0-9-]{1,150}$/;

/** Texte du flux RSC d'une page, morceaux mis bout à bout. */
export function rscPayload(html: string) {
  let text = "";
  for (const match of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    const chunk = z.string().safeParse(JSON.parse(match[1]));
    if (chunk.success) text += chunk.data;
  }
  return text;
}

/** Valeur JSON (tableau ou objet) qui suit `"key":` dans le flux, ou null. */
function jsonAt(text: string, key: string, from = 0): unknown {
  const at = text.indexOf(`"${key}":`, from);
  if (at < 0) return null;
  const start = at + key.length + 3;
  const open = text[start];
  if (open !== "[" && open !== "{") return null;
  const close = open === "[" ? "]" : "}";
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      // Chaîne JSON : ses crochets et accolades ne comptent pas.
      for (index += 1; text[index] !== '"'; index += 1) if (text[index] === "\\") index += 1;
    } else if (char === open) depth += 1;
    else if (char === close && (depth -= 1) === 0) {
      try {
        return JSON.parse(text.slice(start, index + 1));
      } catch {
        // Fragment RSC qui n'est pas du JSON pur (référence « $… » hors chaîne) : traité comme absent.
        return null;
      }
    }
  }
  return null;
}

const metasSchema = z.array(
  z.object({
    format: z.string(),
    lastReviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    decks: z.array(z.object({ name: z.string().min(1), tier: z.string().max(3).optional() })).min(1),
  }),
);

export type LjdRanking = { date: Date; trios: { placement: number; name: string; path: string; stats: MetaDeckStats }[] };

const trioCardSchema = z.object({
  href: z.string().regex(DECKLIST_PATH),
  stats: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
});

/** « 58,1 % » → 58.1 ; « 6 705 » (espaces fines comprises) → 6705 ; « — » → null. */
export function parseFrenchNumber(value: string | undefined): number | null {
  if (!value) return null;
  const digits = value.replace(/[\s\u00a0\u202f%]/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(digits)) return null;
  return Number(digits);
}

/** Classement des trios de la page du jeu, dans l'ordre affiché, avec le chemin de la liste de chacun. */
export function parseLjdRanking(html: string): SourceResult<LjdRanking> {
  const text = rscPayload(html);
  const metas = metasSchema.safeParse(jsonAt(text, "metas"));
  if (!metas.success) return { status: "error", reason: "LJD : classement introuvable sur la page du jeu" };
  const ranked = metas.data.find((meta) => meta.format === RANKED_FORMAT);
  if (!ranked) return { status: "error", reason: `LJD : format « ${RANKED_FORMAT} » absent` };

  const trios: LjdRanking["trios"] = [];
  for (const [index, { name, tier }] of ranked.decks.entries()) {
    // Fiche d'un trio : `"<Trio>":{"front":[…],…,"href":"…/meta-classee/<slug>",…,"stats":[{"label":"Victoires","value":"58,1 %"},…]}`.
    const card = trioCardSchema.safeParse(jsonAt(text, name));
    if (!card.success) continue;
    const stat = (label: string) => card.data.stats?.find((entry) => entry.label === label)?.value;
    const games = parseFrenchNumber(stat("Parties"));
    trios.push({
      placement: index + 1,
      name: name.slice(0, 200),
      path: card.data.href,
      stats: { tier: tier ?? null, winRate: parseFrenchNumber(stat("Victoires")), games: games == null ? null : Math.round(games) },
    });
  }
  if (trios.length === 0) return { status: "error", reason: "LJD : aucune liste de deck liée au classement" };
  return { status: "ok", value: { date: new Date(`${ranked.lastReviewed}T00:00:00Z`), trios } };
}

const sectionsSchema = z
  .array(
    z.object({
      sideboard: z.boolean(),
      cards: z.array(z.object({ qty: z.number().int().min(1).max(9), name: z.string().min(1).max(200) })),
    }),
  )
  .min(1);

/** Code de carte au format de l'autre source (`cb-<nom-sous-titre>`), rapproché du catalogue par `createCardMatcher`. */
const cardCode = (name: string) =>
  `cb-${name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;

/** Liste d'un deck : Légendes et deck principal, puis les sections marquées sideboard. */
export function parseLjdDecklist(html: string, path: string): SourceResult<Pick<ParsedMetaDeck, "cards" | "sideboard">> {
  const sections = sectionsSchema.safeParse(jsonAt(rscPayload(html), "sections"));
  if (!sections.success) return { status: "error", reason: `LJD : liste illisible (${path})` };
  const entries = (sideboard: boolean) =>
    sections.data.filter((section) => section.sideboard === sideboard).flatMap((section) => section.cards.map((card) => ({ code: cardCode(card.name), quantity: card.qty })));
  const cards = entries(false);
  return cards.length > 0 ? { status: "ok", value: { cards, sideboard: entries(true) } } : { status: "error", reason: `LJD : liste vide (${path})` };
}
