// Complète un deck : les exemplaires que le joueur ne possède pas (collection) et ceux qu'il veut retirer
// (--retirer) sortent du deck, puis sont remplacés un par un par la carte permise (possédée, avec une collection)
// qui gagne le plus de parties contre les adversaires. Une carte retirée n'est jamais proposée en remplacement.
// Mêmes graines pour tous les candidats d'une étape : les écarts mesurent la carte, pas le tirage.
import { countsOf, expand } from "../decks";
import type { DeckList } from "../engine";
import { vsTasks, type Defs, type Plafond } from "../etude/commun";
import type { GreedyOptions } from "../ia";
import type { Pool } from "../pool";
import { ownedAllowed } from "../recherche/regles";
import { tauxParties } from "../resultats";
import { r1 } from "./analyses";

/** Exemplaires à sortir du deck, par code de carte. */
export type Retraits = Record<string, number>;

export type Remplacement = { etape: number; sortie: string; raison: "manquante" | "retirée"; remplacant: string; victoires: number; options: { carte: string; victoires: number }[] };

/** Exemplaires du deck au-delà de la collection, par carte (vide si le joueur a tout). */
export function exemplairesManquants(deck: DeckList, plafond: Plafond): Retraits {
  return Object.fromEntries(
    Object.entries(countsOf(deck))
      .map(([c, n]) => [c, n - plafond(c)] as const)
      .filter(([, k]) => k > 0),
  );
}

const sansPonctuation = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Lit « 1 Pyramid Song; 3 Towerfall » (séparateur « ; », nombre facultatif = 1) : cartes du deck à retirer.
 * Nom comparé sans casse, espaces ni ponctuation (« Nocturne OP55N1 » = « Nocturne OP55 N1 »).
 */
export function lireRetraits(texte: string, deck: DeckList, defs: Defs): { status: "ok"; retraits: Retraits } | { status: "error"; message: string } {
  const counts = countsOf(deck);
  const retraits: Retraits = {};
  for (const morceau of texte.split(";").map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d+)\s*[x×]?\s+(.+)$/i.exec(morceau);
    const n = m ? Number(m[1]) : 1;
    const nom = sansPonctuation(m ? m[2] : morceau);
    const code = Object.keys(counts).find((c) => sansPonctuation(defs.get(c)?.name ?? "") === nom);
    if (!code) return { status: "error", message: `« ${morceau} » : aucune carte de ce nom dans le deck` };
    retraits[code] = (retraits[code] ?? 0) + n;
    if (retraits[code] > counts[code]) return { status: "error", message: `« ${morceau} » : le deck n'en a que ${counts[code]}` };
  }
  return { status: "ok", retraits };
}

export async function completerDeck(pool: Pool, defs: Defs, deck: DeckList, field: DeckList[], w: GreedyOptions, plafond: Plafond, retraits: Retraits, parties: number, log: (s: string) => void) {
  const manque = exemplairesManquants(deck, plafond);
  // Par carte : le plus grand des deux (une carte manquante que le joueur retire aussi ne sort qu'une fois).
  const sorties: { code: string; raison: Remplacement["raison"] }[] = [...new Set([...Object.keys(manque), ...Object.keys(retraits)])].flatMap((c) => {
    const k = Math.max(manque[c] ?? 0, retraits[c] ?? 0);
    return Array.from({ length: k }, () => ({ code: c, raison: (retraits[c] ?? 0) > 0 ? ("retirée" as const) : ("manquante" as const) }));
  });
  if (sorties.length === 0) return { deck, remplacements: [] as Remplacement[] };
  const name = (c: string) => defs.get(c)?.name ?? c;
  const counts = countsOf(deck);
  for (const s of sorties) if (--counts[s.code] === 0) delete counts[s.code];
  log(`  exemplaires à remplacer : ${sorties.map((s) => `${name(s.code)} (${s.raison})`).join(", ")}`);
  const remplacements: Remplacement[] = [];
  for (const [i, s] of sorties.entries()) {
    const candidats = ownedAllowed(defs, deck.legends, plafond).filter((c) => !(c in retraits) && (counts[c] ?? 0) < plafond(c));
    const notes: { code: string; victoires: number }[] = [];
    for (const code of candidats) {
      const essai = { ...deck, cards: expand({ ...counts, [code]: (counts[code] ?? 0) + 1 }) };
      const ms = await pool.runMatches(field.flatMap((r) => vsTasks(essai, r, parties, w, `completer-${i}`)));
      notes.push({ code, victoires: r1(100 * tauxParties(ms)) });
    }
    notes.sort((a, b) => b.victoires - a.victoires);
    const choix = notes[0];
    counts[choix.code] = (counts[choix.code] ?? 0) + 1;
    remplacements.push({ etape: i + 1, sortie: name(s.code), raison: s.raison, remplacant: name(choix.code), victoires: choix.victoires, options: notes.slice(0, 5).map((x) => ({ carte: name(x.code), victoires: x.victoires })) });
    log(`  ${i + 1}/${sorties.length} : ${name(s.code)} → ${name(choix.code)} (${choix.victoires} % ; ensuite ${notes.slice(1, 4).map((x) => `${name(x.code)} ${x.victoires} %`).join(", ")})`);
  }
  return { deck: { ...deck, cards: expand(counts) }, remplacements };
}
