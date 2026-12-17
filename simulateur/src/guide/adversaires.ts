// Fiche de chaque adversaire du guide : résumé du matchup, Units qui volent, voleurs du deck, cartes utiles, liste adverse.
import { countsOf, type MetaDeck } from "../decks";
import type { DeckList } from "../engine";
import type { Result } from "../pool";
import { did, lostBlocker, own, r1, r2, seen, wr, type Defs, type Reperes } from "./analyses";

/** Fiche d'un adversaire : résumé, ses Units qui te volent, tes voleurs, tes cartes utiles et sa liste. */
export function perOpponent(defs: Defs, deck: DeckList, opp: MetaDeck, rs: Result[], rep: Reperes) {
  const n = rs.length;
  const nom = (c: string) => defs.get(c)?.name ?? c;
  const adversaire = opp.archetype;
  const oppSteal: Record<string, number> = {};
  const mySteal: Record<string, number> = {};
  let stolen = 0;
  let lost = 0;
  let kills = 0;
  let blocks = 0;
  for (const r of rs)
    for (const e of r.events) {
      if (e.t === "steal" && e.p === 1) {
        oppSteal[e.code] = (oppSteal[e.code] ?? 0) + (e.n ?? 0);
        lost += e.n ?? 0;
      }
      if (e.t === "steal" && e.p === 0) {
        mySteal[e.code] = (mySteal[e.code] ?? 0) + (e.n ?? 0);
        stolen += e.n ?? 0;
      }
      if (e.t === "kill" && e.p === 0) kills++;
      if (e.t === "block" && e.p === 0) blocks++;
    }
  const steal36 = (r: Result) => r.events.filter((e) => e.p === 0 && e.t === "steal" && own(e.turn, r.first, 0) >= 3 && own(e.turn, r.first, 0) <= 6).reduce((s, e) => s + (e.n ?? 0), 0);
  const solo = rs.filter((r) => did(r, (k, c) => k === "solo" && rep.goSolo.includes(c)));
  const perdu = rs.filter(lostBlocker);
  const wins = rs.filter((r) => r.winner === 0);
  const topCodes = (m: Record<string, number>, tot: number, k: number) =>
    Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .slice(0, k)
      .map(([c, v]) => ({ adversaire, carte: nom(c), code: c, part: r1((100 * v) / Math.max(1, tot)) }));
  const cartes = Object.keys(countsOf(deck))
    .map((code) => {
      const vues = rs.filter((r) => seen(r, code));
      return { adversaire, carte: nom(code), impact_pts: r1((wr(vues) ?? 0) - (wr(rs.filter((r) => !seen(r, code))) ?? 0)), parties_vue: vues.length };
    })
    .filter((c) => c.parties_vue >= 60 && c.parties_vue <= n - 60)
    .sort((a, b) => b.impact_pts - a.impact_pts);
  const liste = Object.entries(countsOf(opp))
    .map(([c, q]) => {
      const d = defs.get(c);
      return { adversaire, carte: nom(c), type: d?.type ?? "", cout: d?.cost ?? null, puissance: d?.type === "Unit" ? d.power : null, exemplaires: q };
    })
    .sort((a, b) => (a.type === "Unit" ? 0 : 1) - (b.type === "Unit" ? 0 : 1) || b.exemplaires - a.exemplaires || (b.cout ?? 0) - (a.cout ?? 0));
  return {
    resume: {
      adversaire,
      legends: opp.legends.map(nom).join(", "),
      parties: n,
      victoires: wr(rs),
      en_premier: wr(rs.filter((r) => r.first === 0)),
      en_second: wr(rs.filter((r) => r.first === 1)),
      tour_moyen: r1(rs.reduce((s, r) => s + own(r.turns, r.first, 0), 0) / n),
      prolongation: r1((100 * rs.filter((r) => r.turns > 14).length) / n),
      gigs_voles: r2(stolen / n),
      gigs_perdus: r2(lost / n),
      unites_tuees: r2(kills / n),
      blocages: r2(blocks / n),
      victoires_vol4: wr(rs.filter((r) => steal36(r) >= 4)),
      victoires_vol_moins4: wr(rs.filter((r) => steal36(r) < 4)),
      go_solo_part: r1((100 * solo.length) / n),
      go_solo_victoires: wr(solo),
      victoires_bloqueur_perdu: wr(perdu),
      victoires_sans_bloqueur_perdu: wr(rs.filter((r) => !perdu.includes(r))),
      victoires_avant_t7: r1((100 * wins.filter((r) => own(r.turns, r.first, 0) <= 6).length) / n),
    },
    legendes: opp.legends,
    menaces: topCodes(oppSteal, lost, 5),
    voleurs: topCodes(mySteal, stolen, 4),
    cartes,
    liste,
  };
}
