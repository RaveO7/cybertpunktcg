// Mise en forme des résultats en jeux de données du tableau de bord (un fichier JSON par source, mêmes noms et
// colonnes que le guide modèle) et des visuels (cartes à afficher, en slugs sans le préfixe « cb- »).
import type { runStudy } from "../etude";
import type { DeckList } from "../engine";
import { countsOf } from "../decks";
import type { perOpponent } from "./adversaires";
import type { analyse, Defs, perTurn, playsByTurn, profile, Reperes } from "./analyses";
import { r1 } from "./analyses";
import type { mulliganByOpp, openingStudy } from "./mains";
import type { SideValide } from "./side";

export type Variante = { id: string; nom: string; changements: string; deck: DeckList; parties: number; total: number; per: Record<string, number> };
export type Apprentissage = { history: { gen: number; candidateWinRate: number; validated: number | null; accepted: boolean }[]; finalVsDefault: number };

export type Entrees = {
  defs: Defs;
  study: Awaited<ReturnType<typeof runStudy>>;
  apprentissage: Apprentissage;
  variantes: Variante[];
  origine: DeckList;
  recommandee: Variante;
  reperes: Reperes;
  guide: ReturnType<typeof analyse>;
  matchups: { adversaire: string; matchs: number; victoires: number; partie_1: number; parties_2_3: number; parties: number; en_premier: number | null; en_second: number | null; tours_moyens: number }[];
  tours: ReturnType<typeof perTurn>;
  actions: ReturnType<typeof playsByTurn>;
  adversaires: ReturnType<typeof perOpponent>[];
  profils: { A: ReturnType<typeof profile>; R: ReturnType<typeof profile> };
  mains: Awaited<ReturnType<typeof openingStudy>>;
  mulligans: Awaited<ReturnType<typeof mulliganByOpp>>;
  side: SideValide;
};

const pct = (x: number) => r1(x * 100);
export const slug = (code: string) => code.replace(/^cb-/, "");

function fmt(xs: string[]) {
  const n = new Map<string, number>();
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].map(([c, k]) => (k > 1 ? `${k}× ` : "") + c).join(", ");
}

export function construireDonnees(e: Entrees): Record<string, unknown[]> {
  const { defs, study, guide: g, profils: p } = e;
  const nom = (c: string) => defs.get(c)?.name ?? c;
  const label = (d: string) => (d === e.origine.name ? "Ta liste" : d);
  const A = e.variantes[0];
  const out: Record<string, unknown[]> = {};

  out.g_bilan = [{ ...g.bilan, victoires_liste_origine: p.A.victoires, ecart_vs_origine: r1(p.R.victoires - p.A.victoires) }];
  out.g_matchups = e.matchups;
  for (const k of ["victoire_type", "defaite_type", "finisseurs", "voleurs", "menaces", "mes_pertes", "cibles", "timeline", "milieu", "qualite", "retour", "pieges", "cartes"] as const) out[`g_${k}`] = g[k];
  out.g_mains_types = e.mains.types;
  out.g_mains_cartes = e.mains.cartes;
  const sansCodes = ({ codes: _codes, ...rest }: { codes: string[] }) => rest;
  out.g_mains_exemples = [...e.mains.meilleures.map((m) => ({ ...sansCodes(m), qualite: "meilleure" })), ...e.mains.pires.map((m) => ({ ...sansCodes(m), qualite: "pire" }))];

  const unitCle = e.reperes.unitsCles[0];
  const indicateurs: [keyof typeof p.A, string, string][] = [
    ["victoires", "Victoires", "%"],
    ["gigs_voles_par_partie", "Gigs que tu voles", "par partie"],
    ["gigs_perdus_par_partie", "Gigs que tu perds", "par partie"],
    ["blocages", "Blocages", "par partie"],
    ["units_perdues", "Units perdues", "par partie"],
    ["units_adverses_tuees", "Units adverses tuées", "par partie"],
    ["units_jouees", "Units jouées", "par partie"],
    ...(unitCle ? [["unit_cle_jouee", `${nom(unitCle)} jouée`, "% des parties"] as [keyof typeof p.A, string, string]] : []),
    ["tours_moyens_victoire", "Tour moyen de victoire", "ton tour"],
    ["victoires_rapides_t6", "Victoires avant ton 7e tour", "% des parties"],
    ["defaites_ecrasees_0a2gigs", "Défaites écrasées (0 à 2 Gigs)", "% des parties"],
    ["defaites_serrees_5gigs", "Défaites serrées (5+ Gigs)", "% des parties"],
    ["mulligans", "Mulligans", "% des parties"],
    ["sans_unit_avant_t4", "Aucune Unit avant ton 4e tour", "% des parties"],
    ...(e.reperes.goSolo.length ? [["go_solo", `Go Solo (${e.reperes.goSolo.map(nom).join(" ou ")})`, "% des parties"] as [keyof typeof p.A, string, string]] : []),
  ];
  out.profil_ag = indicateurs.map(([k, indicateur, unite]) => {
    const [o, r] = [p.A[k] as number, p.R[k] as number];
    return { indicateur, unite, origine: o, g: r, ecart: Math.round((r - o) * 100) / 100 };
  });
  const tours = [...new Set([...Object.keys(p.A.victoire_par_tour), ...Object.keys(p.R.victoire_par_tour)].map(Number))].filter((t) => t <= 8).sort((a, b) => a - b);
  out.profil_tours = tours.map((t) => ({ tour: t, origine: p.A.victoire_par_tour[t] ?? 0, g: p.R.victoire_par_tour[t] ?? 0 }));

  out.g_tours = e.tours;
  out.g_actions = e.actions.map(({ code: _c, kind: _k, ...rest }) => rest);
  out.g_adv = e.adversaires.map((a) => a.resume).sort((a, b) => (b.victoires ?? 0) - (a.victoires ?? 0));
  out.g_adv_menaces = e.adversaires.flatMap((a) => a.menaces.map(({ code: _c, ...rest }) => rest));
  out.g_adv_cartes = e.adversaires.flatMap((a) => a.cartes);
  out.g_adv_listes = e.adversaires.flatMap((a) => a.liste);
  out.g_adv_mains = e.mulligans;

  // Side : un plan qui ne gagne pas au moins 1 point à la validation est abandonné.
  const ordre = (out.g_adv as { adversaire: string }[]).map((r) => r.adversaire);
  const res = e.side.resultat.slice().sort((a, b) => ordre.indexOf(a.adversaire) - ordre.indexOf(b.adversaire));
  const contre = new Map<string, string[]>();
  out.side_plans = res.map((r) => {
    const plan = r.gain >= 1 ? r.plan : [];
    for (const x of plan) contre.set(x.entre, [...(contre.get(x.entre) ?? []), r.adversaire]);
    return { adversaire: r.adversaire, poids_meta: r.poids_meta, sans_side: r.sans_side, avec_side: plan.length ? r.avec_side : r.sans_side, gain: plan.length ? r.gain : 0, gain_mesure: r.gain, entrees: fmt(plan.map((x) => x.entre)), sorties: fmt(plan.map((x) => x.sort)) };
  });
  const decksDe = (c: string) => [...new Set(contre.get(c) ?? [])];
  out.side_cartes = e.side.side
    .map((c) => ({ carte: c.carte, exemplaires: c.exemplaires, type: c.type, cout: c.cout, couleur: c.couleur, decks: decksDe(c.carte).length, contre: decksDe(c.carte).join(", ") || "aucun" }))
    .sort((a, b) => b.decks - a.decks);
  out.side_tri = e.side.tri_entrees.slice(0, 15).map((t) => {
    const [adv, v] = Object.entries(t.par_adv).sort((a, b) => b[1] - a[1])[0];
    return { carte: t.carte, meta: t.meta, meilleur_contre: `${adv} (${v >= 0 ? "+" : ""}${v})` };
  });

  out.classement = study.ranking.map((x, i) => ({ rang: i + 1, deck: x.deck === e.origine.name ? `Ta liste (${x.deck})` : x.deck, victoires: pct(x.fieldWR) }));
  const names = study.matrix.decks.map(label);
  out.matrice = names.flatMap((a, i) => names.flatMap((b, j) => (i !== j && Number.isFinite(study.matrix.values[i][j]) ? [{ deck: a, adversaire: b, victoires: pct(study.matrix.values[i][j]) }] : [])));
  out.combos = study.combos.slice(0, 15).map((c) => ({ combo: `${c.a} + ${c.b}`, parties: c.n, victoires: pct(c.winRate), ecart_pts: pct(c.uplift) }));
  out.go_solo = Object.entries(study.moments.soloTiming).flatMap(([legend, rows]) => rows.filter((x) => x.n >= 30).map((x) => ({ legend, tour: x.turn, parties: x.n, victoires: pct(x.winRate) })));
  out.apprentissage = e.apprentissage.history.map((h) => ({ generation: h.gen, meilleure_variante: pct(h.candidateWinRate), revalidee: h.validated === null ? null : pct(h.validated), adoptee: h.accepted ? "oui" : "non" }));
  out.apprentissage_final = [{ victoires_vs_depart: pct(e.apprentissage.finalVsDefault), parties: 2000 }];
  out.poids = Object.entries(study.weights).map(([critere, poids]) => ({ critere, poids }));

  out.variantes = e.variantes.map((v) => {
    const gains = Object.keys(A.per).map((x) => [v.per[x] - A.per[x], x] as const).sort((a, b) => b[0] - a[0]);
    const base = v.id === "A";
    return {
      variante: v.id,
      nom: v.nom,
      changements: v.changements,
      victoires: r1(v.total),
      parties: v.parties,
      ecart_vs_A: r1(v.total - A.total),
      meilleur_gain: base ? "—" : gains[0][1],
      gain_pts: base ? 0 : r1(gains[0][0]),
      pire_perte: base ? "—" : gains[gains.length - 1][1],
      perte_pts: base ? 0 : r1(gains[gains.length - 1][0]),
    };
  });
  out.variantes_matchups = e.variantes.flatMap((v) => Object.entries(v.per).map(([adversaire, victoires]) => ({ variante: v.id, adversaire, victoires, ecart_vs_A: r1(victoires - A.per[adversaire]) })));
  const cur = countsOf(e.origine);
  const rec = countsOf(e.recommandee.deck);
  out.listes = [...new Set([...Object.keys(cur), ...Object.keys(rec)])]
    .map((c) => ({ carte: nom(c), actuelle: cur[c] ?? 0, recommandee: rec[c] ?? 0 }))
    .sort((a, b) => Math.abs(b.recommandee - b.actuelle) - Math.abs(a.recommandee - a.actuelle) || a.carte.localeCompare(b.carte));
  return out;
}
