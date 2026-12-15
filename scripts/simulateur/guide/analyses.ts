// Analyses pures des relevés de parties du deck étudié (joueur 0) : bilan, conditions de victoire, voleurs et
// menaces, milieu de partie, retour depuis une main faible, pièges, tour par tour, adversaire par adversaire.
import { countsOf, type MetaDeck } from "../decks";
import type { DeckList } from "../engine";
import { handCategory, handFeatures } from "../ia";
import type { Result } from "../pool";
import type { CardDef, GameState } from "../types";

export type Defs = Map<string, CardDef>;
/** Cartes repères du deck, choisies d'après les parties : les deux meilleures Units et les Legends à Go Solo. */
export type Reperes = { unitsCles: string[]; goSolo: string[] };

export const win = (r: Result) => (r.winner === 0 ? 1 : r.winner === -1 ? 0.5 : 0);
/** Tour propre d'un joueur (1, 2, 3… pour chacun) à partir du tour global. */
export const own = (turn: number, first: number, p: number) => Math.ceil((turn + (p === first ? 1 : 0)) / 2);
export const r1 = (x: number) => Math.round(x * 10) / 10;
export const r2 = (x: number) => Math.round(x * 100) / 100;
export const wr = (rs: Result[]) => (rs.length ? r1((100 * rs.reduce((s, r) => s + win(r), 0)) / rs.length) : null);

const fake = (defs: Defs) => ({ defs }) as unknown as GameState;
export const handType = (defs: Defs, hand: string[]) => handCategory(handFeatures(fake(defs), hand));
export function handQuality(type: string) {
  return type === "0 Unit" || type === "Units chères seulement (5+)" ? "mauvaise" : type === "1 seule Unit (≤4)" ? "moyenne" : "bonne";
}

const seen = (r: Result, code: string) => r.opening[0].includes(code) || r.events.some((e) => e.t === "draw" && e.p === 0 && e.code === code);
const did = (r: Result, f: (t: string, code: string, turn: number) => boolean) => r.events.some((e) => e.p === 0 && f(e.t, e.code, own(e.turn, r.first, 0)));
const stolenBy = (r: Result, p: number, maxTurn: number) =>
  r.events.filter((e) => e.p === p && e.t === "steal" && own(e.turn, r.first, 0) <= maxTurn).reduce((s, e) => s + (e.n ?? 0), 0);
const lostBlocker = (r: Result) =>
  r.events.some((e, i) => e.p === 0 && e.t === "block" && r.events.slice(i + 1, i + 6).some((x) => x.t === "lost" && x.p === 0 && x.code === e.code && x.turn === e.turn));

/** Les deux Units à l'impact le plus fort et les Legends du deck qui peuvent passer en Go Solo. */
export function reperes(defs: Defs, deck: DeckList, rs: Result[]): Reperes {
  const units = Object.keys(countsOf(deck)).filter((c) => defs.get(c)?.type === "Unit");
  const impact = (c: string) => (wr(rs.filter((r) => seen(r, c))) ?? 0) - (wr(rs.filter((r) => !seen(r, c))) ?? 0);
  return {
    unitsCles: units.sort((a, b) => impact(b) - impact(a)).slice(0, 2),
    goSolo: deck.legends.filter((l) => defs.get(l)?.goSolo),
  };
}

export function cardStats(defs: Defs, deck: DeckList, rs: Result[]) {
  return Object.entries(countsOf(deck))
    .map(([code, copies]) => {
      const vues = rs.filter((r) => seen(r, code));
      const jamais = rs.filter((r) => !seen(r, code));
      const jouees = rs.filter((r) => r.events.some((e) => e.t === "play" && e.p === 0 && e.code === code));
      const ventes = rs.reduce((s, r) => s + r.events.filter((e) => e.t === "sell" && e.p === 0 && e.code === code).length, 0);
      const tours = jouees.map((r) => {
        const e = r.events.find((x) => x.t === "play" && x.p === 0 && x.code === code);
        return e ? own(e.turn, r.first, 0) : 0;
      });
      return {
        carte: defs.get(code)?.name ?? code,
        type: defs.get(code)?.type ?? "",
        cout: defs.get(code)?.cost ?? null,
        exemplaires: copies,
        impact_pts: r1((wr(vues) ?? 0) - (wr(jamais) ?? 0)),
        victoires_vue: wr(vues),
        victoires_jamais_vue: wr(jamais),
        victoires_main_depart: wr(rs.filter((r) => r.opening[0].includes(code))),
        victoires_jouee: wr(jouees),
        parties_jouee: jouees.length,
        tour_moyen_jouee: tours.length ? r1(tours.reduce((a, b) => a + b, 0) / tours.length) : null,
        ventes_par_partie: r2(ventes / Math.max(1, vues.length)),
      };
    })
    .sort((a, b) => b.impact_pts - a.impact_pts);
}

function top(defs: Defs, m: Record<string, number>, total: number, k: number) {
  // Regroupées par nom : deux versions d'un même personnage (V Streetkid et V Corpo) comptent ensemble.
  const parNom: Record<string, number> = {};
  for (const [c, n] of Object.entries(m)) {
    const nom = defs.get(c)?.name ?? c;
    parNom[nom] = (parNom[nom] ?? 0) + n;
  }
  return Object.entries(parNom)
    .sort((a, b) => b[1] - a[1])
    .slice(0, k)
    .map(([carte, nombre]) => ({ carte, nombre, part: r1((100 * nombre) / Math.max(1, total)) }));
}

/** Analyse de toutes les parties de la version étudiée contre le méta. */
export function analyse(defs: Defs, deck: DeckList, rs: Result[], rep: Reperes) {
  const name = (c: string) => defs.get(c)?.name ?? c;
  const winType: Record<string, number> = {};
  const lossType: Record<string, number> = {};
  const finisher: Record<string, number> = {};
  const stealBy: Record<string, number> = {};
  const oppStealBy: Record<string, number> = {};
  const myLost: Record<string, number> = {};
  const killedOpp: Record<string, number> = {};
  let totalSteal = 0;
  let totalOppSteal = 0;
  for (const r of rs) {
    for (const e of r.events) {
      if (e.t === "steal" && e.p === 0) {
        stealBy[e.code] = (stealBy[e.code] ?? 0) + (e.n ?? 0);
        totalSteal += e.n ?? 0;
      }
      if (e.t === "steal" && e.p === 1) {
        oppStealBy[e.code] = (oppStealBy[e.code] ?? 0) + (e.n ?? 0);
        totalOppSteal += e.n ?? 0;
      }
      if (e.t === "lost" && e.p === 0) myLost[e.code] = (myLost[e.code] ?? 0) + 1;
      if (e.t === "kill" && e.p === 0 && e.other) killedOpp[e.other] = (killedOpp[e.other] ?? 0) + 1;
    }
    if (r.winner === 0) {
      const t = r.gigs[0] < 7 ? "Deck adverse vide" : r.turns > 14 ? "Prolongation : majorité des dés" : "7 Gigs au début de ton tour";
      winType[t] = (winType[t] ?? 0) + 1;
      const last = [...r.events].reverse().find((e) => e.t === "steal" && e.p === 0);
      if (last) finisher[last.code] = (finisher[last.code] ?? 0) + 1;
    }
    if (r.winner === 1) {
      const t = r.gigs[1] < 7 ? "Ton deck vide" : r.turns > 14 ? "Prolongation : majorité des dés" : "7 Gigs adverses";
      lossType[t] = (lossType[t] ?? 0) + 1;
    }
  }
  const wins = rs.filter((r) => r.winner === 0);
  const losses = rs.filter((r) => r.winner === 1);
  const sum = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);

  // Écart de Gigs cumulé à la fin de chaque tour de jeu complet (tour global 2t).
  const timeline: { tour: number; issue: string; ecart_cumule: number }[] = [];
  for (const [issue, set] of [["gagnées", wins], ["perdues", losses]] as const) {
    for (let t = 1; t <= 8; t++) {
      let s = 0;
      for (const r of set) for (const e of r.events) if (e.t === "steal" && e.turn <= 2 * t) s += (e.p === 0 ? 1 : -1) * (e.n ?? 0);
      timeline.push({ tour: t, issue, ecart_cumule: r2(s / Math.max(1, set.length)) });
    }
  }

  // Milieu de partie (tes tours 3 à 6) : Gigs volés et Units adverses tuées.
  const ORDRE_V = ["0-1 Gig volé", "2-3 Gigs volés", "4+ Gigs volés"];
  const ORDRE_K = ["0 Unit tuée", "1 Unit tuée", "2+ Units tuées"];
  const mid = new Map<string, Result[]>();
  for (const r of rs) {
    let s = 0;
    let k = 0;
    for (const e of r.events) {
      const t = own(e.turn, r.first, 0);
      if (e.p !== 0 || t < 3 || t > 6) continue;
      if (e.t === "steal") s += e.n ?? 0;
      if (e.t === "kill") k++;
    }
    const key = `${ORDRE_V[s <= 1 ? 0 : s <= 3 ? 1 : 2]}|${ORDRE_K[Math.min(k, 2)]}`;
    mid.set(key, [...(mid.get(key) ?? []), r]);
  }
  const milieu = [...mid]
    .map(([k, set]) => {
      const [vols, kills] = k.split("|");
      return { vols, kills, parties: set.length, victoires: wr(set) };
    })
    .sort((a, b) => ORDRE_V.indexOf(a.vols) - ORDRE_V.indexOf(b.vols) || ORDRE_K.indexOf(a.kills) - ORDRE_K.indexOf(b.kills));

  // Retour depuis une main faible (moyenne ou mauvaise).
  const withQ = rs.map((r) => ({ r, quality: handQuality(handType(defs, r.opening[0])) }));
  const qualite = ["bonne", "moyenne", "mauvaise"].map((q) => {
    const set = withQ.filter((x) => x.quality === q).map((x) => x.r);
    return { qualite: q, parties: set.length, part: r1((100 * set.length) / rs.length), victoires: wr(set) };
  });
  const weak = withQ.filter((x) => x.quality !== "bonne").map((x) => x.r);
  const factors: [string, (r: Result) => boolean][] = [
    ["Une Legend appelée avant ton 3e tour", (r) => did(r, (k, _c, t) => k === "call" && t <= 2)],
    ["Une Unit posée avant ton 3e tour", (r) => did(r, (k, c, t) => k === "play" && defs.get(c)?.type === "Unit" && t <= 2)],
    ...rep.unitsCles.map((u): [string, (r: Result) => boolean] => [`${name(u)} posée avant ton 6e tour`, (r) => did(r, (k, c, t) => k === "play" && c === u && t <= 5)]),
    ...rep.goSolo.map((l): [string, (r: Result) => boolean] => [`${name(l)} en Go Solo`, (r) => did(r, (k, c) => k === "solo" && c === l)]),
    ["Au moins un blocage avant ton 5e tour", (r) => did(r, (k, _c, t) => k === "block" && t <= 4)],
    ["Au moins 2 Gigs volés avant ton 5e tour", (r) => stolenBy(r, 0, 4) >= 2],
  ];
  const retour = factors
    .map(([action, f]) => {
      const oui = weak.filter(f);
      const non = weak.filter((r) => !f(r));
      return { action, parties_oui: oui.length, victoires_oui: wr(oui), victoires_non: wr(non), ecart_pts: r1((wr(oui) ?? 0) - (wr(non) ?? 0)) };
    })
    .filter((x) => x.victoires_non !== null && x.victoires_oui !== null);

  const pieges: { piege: string; parties: number; victoires: number | null; sinon: number | null }[] = [];
  const trap = (piege: string, f: (r: Result) => boolean) => {
    const oui = rs.filter(f);
    if (oui.length >= 100) pieges.push({ piege, parties: oui.length, victoires: wr(oui), sinon: wr(rs.filter((r) => !f(r))) });
  };
  trap("Bloquer et perdre son bloqueur", lostBlocker);
  for (const l of rep.goSolo) trap(`${name(l)} en Go Solo avant ton 4e tour`, (r) => did(r, (k, c, t) => k === "solo" && c === l && t <= 3));
  for (const u of rep.unitsCles) trap(`Vendre un exemplaire de ${name(u)}`, (r) => did(r, (k, c) => k === "sell" && c === u));
  trap("Aucune Unit avant ton 3e tour", (r) => !did(r, (k, c, t) => k === "play" && defs.get(c)?.type === "Unit" && t <= 2));
  trap("Perdre 3+ Gigs avant ton 5e tour", (r) => stolenBy(r, 1, 4) >= 3);
  trap("Aucune vente à ton 1er tour", (r) => !did(r, (k, _c, t) => k === "sell" && t === 1));

  return {
    bilan: { parties: rs.length, victoires: wr(rs), en_premier: wr(rs.filter((r) => r.first === 0)), en_second: wr(rs.filter((r) => r.first === 1)) },
    victoire_type: Object.entries(winType).map(([type, n]) => ({ type, parties: n, part: r1((100 * n) / Math.max(1, wins.length)) })),
    defaite_type: Object.entries(lossType).map(([type, n]) => ({ type, parties: n, part: r1((100 * n) / Math.max(1, losses.length)) })),
    finisseurs: top(defs, finisher, wins.length, 12),
    voleurs: top(defs, stealBy, totalSteal, 12),
    menaces: top(defs, oppStealBy, totalOppSteal, 12),
    mes_pertes: top(defs, myLost, sum(myLost), 12),
    cibles: top(defs, killedOpp, sum(killedOpp), 10),
    timeline,
    milieu,
    qualite,
    retour,
    pieges,
    cartes: cardStats(defs, deck, rs),
  };
}

/** Moyennes à chacun de tes tours (1 à 7), parties gagnées et perdues. */
export function perTurn(defs: Defs, rs: Result[]) {
  const rows = [];
  for (const [issue, set] of [["gagnées", rs.filter((r) => r.winner === 0)], ["perdues", rs.filter((r) => r.winner === 1)]] as const) {
    for (let t = 1; t <= 7; t++) {
      const m = { units: 0, ventes: 0, appels: 0, vols: 0, pertes: 0, blocages: 0, tues: 0, joue: 0, n: 0 };
      for (const r of set) {
        if (own(r.turns, r.first, 0) < t) continue;
        m.n++;
        // Tour adverse qui suit ton t-ième tour.
        const suivant = r.first === 0 ? t : t + 1;
        for (const e of r.events) {
          const mine = e.p === 0 && own(e.turn, r.first, 0) === t;
          if (mine && e.t === "play") {
            m.joue++;
            if (defs.get(e.code)?.type === "Unit") m.units++;
          }
          if (mine && e.t === "sell") m.ventes++;
          if (mine && e.t === "call") m.appels++;
          if (mine && e.t === "steal") m.vols += e.n ?? 0;
          if (mine && e.t === "kill") m.tues++;
          if (e.p === 1 && e.t === "steal" && own(e.turn, r.first, 1) === suivant) m.pertes += e.n ?? 0;
          if (e.p === 0 && e.t === "block" && own(e.turn, r.first, 1) === suivant) m.blocages++;
        }
      }
      const a = (x: number) => r2(x / Math.max(1, m.n));
      rows.push({ tour: t, issue, parties: m.n, cartes_jouees: a(m.joue), units_posees: a(m.units), ventes: a(m.ventes), appels_legend: a(m.appels), gigs_voles: a(m.vols), unites_tuees: a(m.tues), gigs_perdus_ensuite: a(m.pertes), blocages_ensuite: a(m.blocages) });
    }
  }
  return rows;
}

/** Cartes jouées, appels et Go Solo à chacun de tes tours (1 à 7) : fréquence et victoires. */
export function playsByTurn(defs: Defs, rs: Result[]) {
  const base = wr(rs) ?? 0;
  const map = new Map<string, Result[]>();
  const codeOf = new Map<string, { code: string; kind: string }>();
  for (const r of rs) {
    const vu = new Set<string>();
    for (const e of r.events) {
      if (e.p !== 0 || !["play", "solo", "call"].includes(e.t)) continue;
      const t = own(e.turn, r.first, 0);
      if (t > 7) continue;
      const nom = defs.get(e.code)?.name ?? e.code;
      const k = `${t}|${e.t === "solo" ? `${nom} (Go Solo)` : e.t === "call" ? `Appel de ${nom}` : nom}`;
      if (vu.has(k)) continue;
      vu.add(k);
      map.set(k, [...(map.get(k) ?? []), r]);
      codeOf.set(k, { code: e.code, kind: e.t });
    }
  }
  return [...map]
    .map(([cle, set]) => {
      const [t, action] = cle.split("|");
      const { code, kind } = codeOf.get(cle) as { code: string; kind: string };
      return { tour: Number(t), action, parties: set.length, part: r1((100 * set.length) / rs.length), victoires: wr(set), ecart_pts: r1((wr(set) ?? 0) - base), cle, code, kind };
    })
    .filter((x) => x.part >= 3)
    .sort((a, b) => a.tour - b.tour || b.parties - a.parties);
}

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

/** Profil de jeu d'une liste sur un lot de parties (pour comparer la liste d'origine et la recommandée). */
export function profile(defs: Defs, rs: Result[], rep: Reperes) {
  const n = rs.length;
  const wins = rs.filter((r) => r.winner === 0);
  const losses = rs.filter((r) => r.winner === 1);
  const m = { voles: 0, perdus: 0, tues: 0, perdues: 0, blocages: 0, units: 0, ventes: 0, voles4: 0, perdus4: 0 };
  let firstSum = 0;
  let firstN = 0;
  let sansUnit = 0;
  let cle = 0;
  let solo = 0;
  const victoireParTour: Record<number, number> = {};
  for (const r of rs) {
    let firstUnit = 99;
    for (const e of r.events) {
      const t = own(e.turn, r.first, e.p);
      if (e.t === "steal" && e.p === 0) {
        m.voles += e.n ?? 0;
        if (t <= 4) m.voles4 += e.n ?? 0;
      }
      if (e.t === "steal" && e.p === 1) {
        m.perdus += e.n ?? 0;
        if (t <= 4) m.perdus4 += e.n ?? 0;
      }
      if (e.p !== 0) continue;
      if (e.t === "kill") m.tues++;
      if (e.t === "lost") m.perdues++;
      if (e.t === "block") m.blocages++;
      if (e.t === "sell") m.ventes++;
      if (e.t === "play" && defs.get(e.code)?.type === "Unit") {
        m.units++;
        firstUnit = Math.min(firstUnit, t);
      }
    }
    if (firstUnit < 99) {
      firstSum += firstUnit;
      firstN++;
    }
    if (firstUnit > 3) sansUnit++;
    if (rep.unitsCles[0] && did(r, (k, c) => k === "play" && c === rep.unitsCles[0])) cle++;
    if (did(r, (k, c) => k === "solo" && rep.goSolo.includes(c))) solo++;
    if (r.winner === 0) {
      const t = own(r.turns, r.first, 0);
      victoireParTour[t] = (victoireParTour[t] ?? 0) + 1;
    }
  }
  const avg = (x: number) => r2(x / n);
  const pc = (x: number) => r1((100 * x) / n);
  const tourMoyen = (set: Result[]) => r2(set.reduce((s, r) => s + own(r.turns, r.first, 0), 0) / Math.max(1, set.length));
  return {
    victoires: pc(wins.length + 0.5 * rs.filter((r) => r.winner === -1).length),
    tours_moyens_victoire: tourMoyen(wins),
    tours_moyens_defaite: tourMoyen(losses),
    victoires_rapides_t6: pc(wins.filter((r) => own(r.turns, r.first, 0) <= 6).length),
    defaites_ecrasees_0a2gigs: pc(losses.filter((r) => r.gigs[0] <= 2).length),
    defaites_serrees_5gigs: pc(losses.filter((r) => r.gigs[0] >= 5).length),
    gigs_voles_par_partie: avg(m.voles),
    gigs_perdus_par_partie: avg(m.perdus),
    gigs_voles_t1a4: avg(m.voles4),
    gigs_perdus_t1a4: avg(m.perdus4),
    units_adverses_tuees: avg(m.tues),
    units_perdues: avg(m.perdues),
    blocages: avg(m.blocages),
    units_jouees: avg(m.units),
    tour_premiere_unit: r2(firstSum / Math.max(1, firstN)),
    sans_unit_avant_t4: pc(sansUnit),
    mulligans: pc(rs.filter((r) => r.mulligan[0]).length),
    unit_cle_jouee: pc(cle),
    go_solo: pc(solo),
    ventes: avg(m.ventes),
    victoire_par_tour: victoireParTour,
  };
}
