// Résultat de la recherche du meilleur deck mis en jeux de données du tableau de bord (un fichier JSON par
// source) et en visuels (cartes à afficher, en slugs sans « cb- »). Chaque deck publié passe d'abord par
// l'analyse de deck de l'app : une anomalie est un bug de la recherche, la publication s'arrête.
import { analyzeDeck, deckToText, type DeckEntry } from "../../../src/lib/deck-rules";
import type { CardDTO } from "../../../src/lib/types";
import { UNSUPPORTED } from "../cards";
import type { DeckList } from "../engine";
import { r1, type Defs } from "../guide/analyses";
import { slug } from "../guide/donnees";
import type { SearchResult } from "./index";
import { toDeckList } from "./genome-deck";

const entries = (codes: string[]): DeckEntry[] => [...new Set(codes)].map((cardId) => ({ cardId, quantity: codes.filter((c) => c === cardId).length }));

/** Analyse d'un deck du simulateur par les règles de l'app (cartes indexées par code). */
export function appAnalysis(deck: DeckList, side: string[], cards: Map<string, CardDTO>) {
  const a = analyzeDeck(entries([...deck.legends, ...deck.cards]), cards, entries(side));
  if (!a.valid) throw new Error(`Deck hors règles (${deck.name}) : ${JSON.stringify(a.issues)}`);
  return a;
}

export type Contexte = { defs: Defs; cards: Map<string, CardDTO>; metas: number; scale: number; ia: string };

export function construireDonnees(r: SearchResult, c: Contexte): Record<string, unknown[]> {
  const name = (code: string) => c.defs.get(code)?.name ?? code;
  const trioName = (legends: string[]) => legends.map(name).join(" / ");
  const winner = toDeckList(r.winner.genome, "Meilleur deck");
  const side = r.side.side.flatMap((s) => Array<string>(s.exemplaires).fill(s.code));
  const analysis = appAnalysis(winner, side, c.cards);
  for (const f of r.finalists) appAnalysis(toDeckList(f.genome, trioName(f.genome.legends)), [], c.cards);

  const ligne = (code: string, exemplaires: number) => {
    const d = c.defs.get(code);
    return { carte: name(code), code, type: d?.type ?? "", cout: d?.cost ?? null, couleur: d?.color ?? "", exemplaires };
  };
  return {
    trios: r.trios.map((t, i) => ({ rang: i + 1, trio: trioName(t.legends), victoires_criblage: t.score, retenu: i < r.volumes.evolution.trios ? "oui" : "non" })),
    generations: r.generations.map((g) => ({ generation: g.generation, trio: trioName(g.trio), meilleur: g.meilleur, moyenne: g.moyenne })),
    meilleur_deck: [...winner.legends.map((l) => ligne(l, 1)), ...Object.entries(r.winner.genome.counts).map(([code, n]) => ligne(code, n))],
    liste_texte: [{ texte: deckToText([...analysis.legends, ...analysis.main], analysis.sideboard), cartes: analysis.mainCount, side: analysis.sideboardCount }],
    matchups: Object.entries(r.winner.per)
      .map(([adversaire, v]) => ({ adversaire, victoires: r1(v), parties: r.volumes.validation }))
      .sort((a, b) => b.victoires - a.victoires),
    side: r.side.side.map((s) => ({ carte: s.carte, code: s.code, type: s.type, cout: s.cout, couleur: s.couleur, exemplaires: s.exemplaires })),
    side_plans: r.side.resultat.map((p) => ({ adversaire: p.adversaire, sans_side: p.sans_side, avec_side: p.avec_side, gain: p.gain, plan: p.plan.map((x) => `${x.entre} pour ${x.sort}`).join(", ") })),
    finalistes: r.finalists.map((f, i) => ({ rang: i + 1, trio: trioName(f.genome.legends), cartes: Object.values(f.genome.counts).reduce((s, x) => s + x, 0), victoires: r1(f.score), parties: f.parties })),
    methode: [
      { cle: "trios criblés", valeur: r.trios.length },
      { cle: "parties par trio au criblage", valeur: r.volumes.criblage },
      { cle: "trios retenus pour l'évolution", valeur: r.volumes.evolution.trios },
      { cle: "population par trio", valeur: r.volumes.evolution.population },
      { cle: "générations", valeur: r.volumes.evolution.generations },
      { cle: "parties par adversaire pendant l'évolution", valeur: r.volumes.evolution.parParAdversaire },
      { cle: "parties par adversaire à la validation", valeur: r.volumes.validation },
      { cle: "adversaires méta", valeur: c.metas },
      { cle: "decks du panthéon", valeur: r.hall.length },
      { cle: "échelle", valeur: c.scale },
      { cle: "IA", valeur: c.ia },
      { cle: "cartes non codées exclues", valeur: [...UNSUPPORTED].filter((u) => c.defs.has(u)).map(name).join(", ") },
    ],
  };
}

export function construireVisuels(r: SearchResult, defs: Defs) {
  const counts = r.winner.genome.counts;
  const byType = (type: string) =>
    Object.keys(counts)
      .filter((code) => defs.get(code)?.type === type)
      .sort((a, b) => (defs.get(a)?.cost ?? 0) - (defs.get(b)?.cost ?? 0))
      .map((code) => [slug(code), counts[code]]);
  const deck = [
    ["Units", byType("Unit")],
    ["Gear", byType("Gear")],
    ["Programmes", byType("Program")],
  ].filter(([, cs]) => cs.length > 0);
  const side = r.side.side.map((s) => [slug(s.code), s.exemplaires]);
  const codes = [...r.winner.genome.legends, ...Object.keys(counts), ...r.side.side.map((s) => s.code), ...r.finalists.flatMap((f) => f.genome.legends)];
  return { hero: r.winner.genome.legends.map(slug), deck, side, finalistes: r.finalists.map((f) => f.genome.legends.map(slug)), codes: [...new Set(codes)] };
}
