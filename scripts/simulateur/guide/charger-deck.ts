// Trouve le deck à étudier par son nom : decks des joueurs en production (lecture seule), sinon un
// archétype méta de la base locale (« Dexter / Saburo / Smasher »).
import { postgresModule, prodUrl } from "../../prod-database";
import { expand, type MetaDeck } from "../decks";
import type { DeckList } from "../engine";

export type DeckTrouve = { status: "ok"; deck: DeckList; source: string } | { status: "error"; message: string };

type DeckProd = { id: string; name: string; updatedAt: Date; cards: { quantity: number; card: { code: string; cardType: string | null } }[] };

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

/** Decks de production dont l'identifiant vaut la recherche ou dont le nom la contient (casse ignorée : filtrée ici, le client est typé SQLite). */
async function decksProd(recherche: string): Promise<DeckProd[]> {
  const { PrismaClient } = postgresModule();
  const db = new PrismaClient({ datasourceUrl: prodUrl() });
  try {
    const q = recherche.trim().toLowerCase();
    const ids = (await db.deck.findMany({ select: { id: true, name: true } })).filter((d) => d.id === recherche.trim() || d.name.toLowerCase().includes(q)).map((d) => d.id);
    return await db.deck.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, updatedAt: true, cards: { select: { quantity: true, card: { select: { code: true, cardType: true } } } } },
    });
  } finally {
    await db.$disconnect();
  }
}

export function deckDepuisLignes(name: string, lignes: { quantity: number; card: { code: string; cardType: string | null } }[]): DeckList {
  const legends = lignes.filter((l) => l.card.cardType === "Legend").map((l) => l.card.code);
  const cards = expand(Object.fromEntries(lignes.filter((l) => l.card.cardType !== "Legend").map((l) => [l.card.code, l.quantity])));
  return { name, legends, cards };
}

export async function chargerDeck(recherche: string, metas: MetaDeck[]): Promise<DeckTrouve> {
  const prod = await decksProd(recherche);
  if (prod.length > 0) {
    const choix = choisirDeck(prod, recherche);
    if (choix.status === "error") return choix;
    const d = choix.deck;
    return { status: "ok", deck: deckDepuisLignes(d.name, d.cards), source: `deck « ${d.name} » (production, lecture seule, modifié le ${d.updatedAt.toISOString().slice(0, 10)})` };
  }
  const meta = choisirDeck(
    metas.map((m) => ({ ...m, name: m.archetype })),
    recherche,
  );
  if (meta.status === "error") return { status: "error", message: `${meta.message} (ni en production ni parmi les archétypes méta)` };
  return { status: "ok", deck: { name: meta.deck.archetype, legends: meta.deck.legends, cards: meta.deck.cards }, source: `archétype méta « ${meta.deck.archetype} » (base locale)` };
}
