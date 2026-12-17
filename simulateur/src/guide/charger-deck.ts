// Trouve le deck à étudier par son nom : decks des joueurs (base de production, lecture seule), sinon un
// archétype méta (« Dexter / Saburo / Smasher »).
import { z } from "zod";
import { lire } from "../base";
import { archetypeName, expand, type MetaDeck } from "../decks";
import type { DeckList } from "../engine";
import type { Plafond } from "../etude/commun";

export type DeckTrouve = { status: "ok"; deck: DeckList; source: string } | { status: "error"; message: string };

type Ligne = { quantity: number; card: { code: string; cardType: string | null } };

type Candidat = { name: string; id?: string; updatedAt?: Date };

const decrire = (d: Candidat) => (d.id ? `« ${d.name} » (id ${d.id}${d.updatedAt ? `, modifié le ${d.updatedAt.toISOString().slice(0, 10)}` : ""})` : `« ${d.name} »`);

/** Choisit un deck : identifiant exact, puis nom exact, sinon un seul nom qui contient la recherche. */
export function choisirDeck<T extends Candidat>(decks: T[], recherche: string): { status: "ok"; deck: T } | { status: "error"; message: string } {
  const q = recherche.trim().toLowerCase();
  const parId = decks.find((d) => d.id === recherche.trim());
  if (parId) return { status: "ok", deck: parId };
  const exact = decks.filter((d) => d.name.trim().toLowerCase() === q);
  if (exact.length === 1) return { status: "ok", deck: exact[0] };
  // Plusieurs decks du même nom (joueurs différents) : seul l'identifiant les départage.
  const proches = exact.length > 1 ? exact : decks.filter((d) => d.name.toLowerCase().includes(q));
  if (proches.length === 1) return { status: "ok", deck: proches[0] };
  if (proches.length === 0) return { status: "error", message: `aucun deck ne contient « ${recherche} »` };
  return { status: "error", message: `plusieurs decks correspondent, relancer avec --deck <id> : ${proches.map(decrire).join(", ")}` };
}

const deckSchema = z.object({ id: z.string(), name: z.string(), updatedAt: z.date() });
const ligneSchema = z.object({ deckId: z.string(), quantity: z.number().int(), code: z.string(), cardType: z.string().nullable() });

/** Decks des joueurs dont l'identifiant vaut la recherche ou dont le nom la contient (casse ignorée). */
async function decksJoueurs(recherche: string): Promise<(Candidat & { id: string; updatedAt: Date; cards: Ligne[] })[]> {
  const decks = z.array(deckSchema).parse(
    await lire(`SELECT id, name, "updatedAt" FROM "Deck" WHERE id = $1 OR name ILIKE '%' || $2 || '%'`, [recherche.trim(), recherche.trim().replace(/[\\%_]/g, "\\$&")]),
  );
  if (decks.length === 0) return [];
  const lignes = z.array(ligneSchema).parse(
    await lire(`SELECT dc."deckId", dc.quantity, c.code, c."cardType" FROM "DeckCard" dc JOIN "Card" c ON c.id = dc."cardId" WHERE dc."deckId" = ANY($1)`, [decks.map((d) => d.id)]),
  );
  return decks.map((d) => ({ ...d, cards: lignes.filter((l) => l.deckId === d.id).map((l) => ({ quantity: l.quantity, card: { code: l.code, cardType: l.cardType } })) }));
}

export function deckDepuisLignes(name: string, lignes: Ligne[]): DeckList {
  const legends = lignes.filter((l) => l.card.cardType === "Legend").map((l) => l.card.code);
  const cards = expand(Object.fromEntries(lignes.filter((l) => l.card.cardType !== "Legend").map((l) => [l.card.code, l.quantity])));
  return { name, legends, cards };
}

/** Un lien de l'app (…/decks/meta/<id>, …/decks/<id>) vaut son identifiant (dernier segment). */
export const rechercheDepuisLien = (recherche: string) => (/^https?:\/\//.test(recherche.trim()) ? (new URL(recherche.trim()).pathname.split("/").filter(Boolean).pop() ?? "") : recherche.trim());

/** Deck méta de la production par son identifiant (liste principale, sans le side). */
async function deckMeta(id: string): Promise<DeckList | null> {
  const lignes = z.array(ligneSchema).parse(
    await lire(`SELECT mc."deckId", mc.quantity, c.code, c."cardType" FROM "MetaDeckCard" mc JOIN "Card" c ON c.id = mc."cardId" WHERE mc."deckId" = $1 AND NOT mc.sideboard`, [id]),
  );
  if (lignes.length === 0) return null;
  const deck = deckDepuisLignes("", lignes.map((l) => ({ quantity: l.quantity, card: { code: l.code, cardType: l.cardType } })));
  return { ...deck, name: archetypeName(deck.legends) };
}

export async function chargerDeck(saisie: string, metas: MetaDeck[]): Promise<DeckTrouve> {
  const recherche = rechercheDepuisLien(saisie);
  const meta = await deckMeta(recherche);
  if (meta) return { status: "ok", deck: meta, source: `deck méta ${recherche} « ${meta.name} » (production, lecture seule)` };
  const joueurs = await decksJoueurs(recherche);
  if (joueurs.length > 0) {
    const choix = choisirDeck(joueurs, recherche);
    if (choix.status === "error") return choix;
    const d = choix.deck;
    return { status: "ok", deck: deckDepuisLignes(d.name, d.cards), source: `deck « ${d.name} » (production, lecture seule, modifié le ${d.updatedAt.toISOString().slice(0, 10)})` };
  }
  const archetype = choisirDeck(
    metas.map((m) => ({ ...m, name: m.archetype })),
    recherche,
  );
  if (archetype.status === "error") return { status: "error", message: `${archetype.message} (ni parmi les decks des joueurs ni parmi les archétypes méta)` };
  return { status: "ok", deck: { name: archetype.deck.archetype, legends: archetype.deck.legends, cards: archetype.deck.cards }, source: `archétype méta « ${archetype.deck.archetype} »` };
}

const possedeSchema = z.object({ code: z.string(), quantite: z.coerce.number().int() });

/** Collection d'un joueur (lecture seule, e-mail ou identifiant) : exemplaires par carte, toutes impressions confondues. */
export async function chargerCollection(joueur: string): Promise<{ status: "ok"; plafond: Plafond; cartes: number } | { status: "error"; message: string }> {
  const users = z.array(z.object({ id: z.string() })).parse(await lire(`SELECT id FROM "User" WHERE id = $1 OR email = $1 LIMIT 1`, [joueur]));
  if (users.length === 0) return { status: "error", message: `aucun joueur « ${joueur} » en production` };
  const possede = new Map(
    z
      .array(possedeSchema)
      .parse(
        await lire(
          `SELECT c.code, SUM(i.quantity) AS quantite
             FROM "CollectionItem" i JOIN "Printing" p ON p.id = i."printingId" JOIN "Card" c ON c.id = p."cardId"
            WHERE i."userId" = $1 GROUP BY c.code`,
          [users[0].id],
        ),
      )
      .map((r) => [r.code, r.quantite]),
  );
  return { status: "ok", plafond: (code) => Math.min(3, possede.get(code) ?? 0), cartes: possede.size };
}
