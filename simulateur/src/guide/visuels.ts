// Cartes à montrer dans le guide (images) : Legends, liste recommandée par type avec ses écarts, cartes clés,
// carte de chaque tour, mains d'exemple, side et, par adversaire, ses Legends et ses Units qui volent le plus.
// Les textes sont des propositions tirées des chiffres : la page finale peut les réécrire.
import { countsOf } from "../decks";
import type { Entrees } from "./donnees";
import { slug } from "./donnees";

type Fig = [string, number, string | null];

export function construireVisuels(e: Entrees) {
  const { defs } = e;
  const cur = countsOf(e.origine);
  const rec = countsOf(e.recommandee.deck);
  const tag = (c: string) => {
    const d = (rec[c] ?? 0) - (cur[c] ?? 0);
    return !cur[c] ? "nouveau" : d > 0 ? `+${d}` : d < 0 ? `−${-d}` : null;
  };
  const deck: [string, Fig[]][] = (
    [
      ["Unit", "Units"],
      ["Gear", "Gear"],
      ["Program", "Programmes"],
    ] as const
  )
    .map(([type, label]): [string, Fig[]] => [
      label,
      Object.keys(rec)
        .filter((c) => defs.get(c)?.type === type)
        .sort((a, b) => (defs.get(a)?.cost ?? 0) - (defs.get(b)?.cost ?? 0) || (defs.get(a)?.name ?? "").localeCompare(defs.get(b)?.name ?? ""))
        .map((c): Fig => [slug(c), rec[c], tag(c)]),
    ])
    .filter(([, cs]) => cs.length > 0);

  // Cartes clés : les 5 meilleures cartes de la liste recommandée par impact.
  const parNom = new Map(Object.keys(rec).map((c) => [defs.get(c)?.name ?? c, c]));
  const keys = e.guide.cartes.slice(0, 5).map((c) => [slug(parNom.get(c.carte) ?? c.carte), `+${c.impact_pts} points quand elle est vue.`]);

  // Carte de chaque tour : la carte (ou le Go Solo) la plus jouée parmi celles au-dessus de la moyenne.
  const turns = [1, 2, 3, 4, 5, 6, 7].map((t) => {
    const a = e.actions.filter((x) => x.tour === t && x.kind !== "call" && x.ecart_pts > 0).sort((x, y) => y.parties - x.parties)[0] ?? e.actions.filter((x) => x.tour === t && x.kind !== "call")[0];
    return a ? slug(a.code) : null;
  });

  const chere = e.mains.rows.find((m) => m.type === "Units chères seulement (5+)");
  const hands = {
    bonne: (e.mains.meilleures[0]?.codes ?? []).map(slug),
    chere: (chere?.codes ?? []).map(slug),
    mauvaise: (e.mains.pires[0]?.codes ?? []).map(slug),
  };

  const plans = e.side.resultat.filter((r) => r.gain >= 1);
  const side = e.side.side.map((s) => [slug(s.code), s.exemplaires, new Set(plans.filter((r) => r.plan.some((p) => p.entre === s.carte)).map((r) => r.adversaire)).size]);

  const strips: Record<string, [string, string[]][]> = {};
  for (const a of e.adversaires) {
    const units = a.menaces.filter((m) => defs.get(m.code)?.type === "Unit").slice(0, 3).map((m) => slug(m.code));
    strips[a.resume.adversaire] = [["Ses Legends", a.legendes.map(slug)], ...(units.length ? [["Ses Units qui te volent le plus", units] as [string, string[]]] : [])];
  }

  // Toutes les cartes affichées, pour copier leurs images.
  const codes = new Set<string>([...e.recommandee.deck.legends, ...Object.keys(rec), ...e.side.side.map((s) => s.code)]);
  for (const a of e.adversaires) for (const c of [...a.legendes, ...a.menaces.map((m) => m.code)]) codes.add(c);
  return { hero: e.recommandee.deck.legends.map(slug), deck, keys, turns, hands, side, strips, codes: [...codes] };
}
