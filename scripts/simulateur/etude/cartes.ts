// Statistiques de cartes, combinaisons jouées dans le même tour et moments clés (appels, Go Solo).
import { countsOf } from "../decks";
import type { DeckList } from "../engine";
import type { Result } from "../pool";
import { score, type Defs } from "./commun";

type CardStat = {
  code: string;
  name: string;
  copies: number;
  seenGames: number;
  seenWR: number;
  notSeenWR: number;
  impact: number;
  openingWR: number;
  openingGames: number;
  playedGames: number;
  playedWR: number;
  avgTurnPlayed: number;
  soldRate: number;
};

export function cardStats(defs: Defs, deck: DeckList, rs: Result[]): CardStat[] {
  const counts = countsOf(deck);
  const out: CardStat[] = [];
  for (const [code, copies] of Object.entries(counts)) {
    let seenN = 0, seenW = 0, notN = 0, notW = 0, openN = 0, openW = 0, playN = 0, playW = 0, turnSum = 0, turnN = 0, sold = 0;
    for (const r of rs) {
      const win = r.winner === 0 ? 1 : r.winner === -1 ? 0.5 : 0;
      const seen = r.opening[0].includes(code) || r.events.some((e) => e.t === "draw" && e.p === 0 && e.code === code);
      if (seen) {
        seenN++;
        seenW += win;
      } else {
        notN++;
        notW += win;
      }
      if (r.opening[0].includes(code)) {
        openN++;
        openW += win;
      }
      const plays = r.events.filter((e) => e.t === "play" && e.p === 0 && e.code === code);
      if (plays.length) {
        playN++;
        playW += win;
        turnSum += plays[0].turn;
        turnN++;
      }
      sold += r.events.filter((e) => e.t === "sell" && e.p === 0 && e.code === code).length;
    }
    const seenWR = seenN ? seenW / seenN : 0;
    const notSeenWR = notN ? notW / notN : 0;
    out.push({
      code,
      name: defs.get(code)?.name ?? code,
      copies,
      seenGames: seenN,
      seenWR,
      notSeenWR,
      impact: seenWR - notSeenWR,
      openingWR: openN ? openW / openN : 0,
      openingGames: openN,
      playedGames: playN,
      playedWR: playN ? playW / playN : 0,
      avgTurnPlayed: turnN ? turnSum / turnN : 0,
      soldRate: seenN ? sold / seenN : 0,
    });
  }
  return out.sort((a, b) => b.impact - a.impact);
}

// ---------- 3. Combinaisons jouées dans le même tour ----------

type Combo = { a: string; b: string; n: number; winRate: number; baseline: number; uplift: number };

export function combos(defs: Defs, rs: Result[], minCount: number): Combo[] {
  const pairGames = new Map<string, { n: number; w: number }>();
  const cardGames = new Map<string, { n: number; w: number }>();
  for (const r of rs) {
    const win = r.winner === 0 ? 1 : r.winner === -1 ? 0.5 : 0;
    const byTurn = new Map<number, Set<string>>();
    const played = new Set<string>();
    for (const e of r.events) {
      if (e.p !== 0 || (e.t !== "play" && e.t !== "solo" && e.t !== "call" && e.t !== "ability")) continue;
      const key = e.t === "play" ? e.code : `${e.t}:${e.code}`;
      played.add(key);
      if (!byTurn.has(e.turn)) byTurn.set(e.turn, new Set());
      byTurn.get(e.turn)?.add(key);
    }
    for (const c of played) {
      const s = cardGames.get(c) ?? { n: 0, w: 0 };
      s.n++;
      s.w += win;
      cardGames.set(c, s);
    }
    const pairs = new Set<string>();
    for (const set of byTurn.values()) {
      const arr = [...set].sort();
      for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) pairs.add(`${arr[i]}|${arr[j]}`);
    }
    for (const p of pairs) {
      const s = pairGames.get(p) ?? { n: 0, w: 0 };
      s.n++;
      s.w += win;
      pairGames.set(p, s);
    }
  }
  const label = (k: string) => {
    const [kind, code] = k.includes(":") ? k.split(":") : ["", k];
    const name = defs.get(code)?.name ?? code;
    return kind === "solo" ? `${name} (Go Solo)` : kind === "call" ? `Appel ${name}` : kind === "ability" ? `${name} (capacité)` : name;
  };
  const out: Combo[] = [];
  for (const [k, s] of pairGames) {
    if (s.n < minCount) continue;
    const [a, b] = k.split("|");
    const ga = cardGames.get(a);
    const gb = cardGames.get(b);
    const baseline = ((ga ? ga.w / ga.n : 0) + (gb ? gb.w / gb.n : 0)) / 2;
    out.push({ a: label(a), b: label(b), n: s.n, winRate: s.w / s.n, baseline, uplift: s.w / s.n - baseline });
  }
  return out.sort((x, y) => y.uplift - x.uplift);
}

// ---------- 4. Moments clés ----------

export function keyMoments(defs: Defs, rs: Result[]) {
  const legends = new Map<string, { firstCall: number[]; callWins: number; called: number; solo: number[]; soloWins: number; soloN: number }>();
  const firstCallBy = new Map<string, { n: number; w: number }>();
  const killTargets = new Map<string, number>();
  for (const r of rs) {
    const win = r.winner === 0 ? 1 : r.winner === -1 ? 0.5 : 0;
    let firstCall = true;
    for (const e of r.events) {
      if (e.p !== 0) continue;
      if (e.t === "call") {
        const s = legends.get(e.code) ?? { firstCall: [], callWins: 0, called: 0, solo: [], soloWins: 0, soloN: 0 };
        s.called++;
        s.callWins += win;
        s.firstCall.push(e.turn);
        legends.set(e.code, s);
        if (firstCall) {
          const f = firstCallBy.get(e.code) ?? { n: 0, w: 0 };
          f.n++;
          f.w += win;
          firstCallBy.set(e.code, f);
          firstCall = false;
        }
      }
      if (e.t === "solo") {
        const s = legends.get(e.code) ?? { firstCall: [], callWins: 0, called: 0, solo: [], soloWins: 0, soloN: 0 };
        s.solo.push(e.turn);
        s.soloN++;
        s.soloWins += win;
        legends.set(e.code, s);
      }
      if (e.t === "kill" && e.other) killTargets.set(e.other, (killTargets.get(e.other) ?? 0) + 1);
    }
  }
  // Tour (du joueur) où le Go Solo est joué : tours globaux convertis en « n-ième tour du joueur ».
  const soloTiming: Record<string, { turn: number; n: number; winRate: number }[]> = {};
  for (const r of rs) {
    const win = r.winner === 0 ? 1 : r.winner === -1 ? 0.5 : 0;
    for (const e of r.events) {
      if (e.p !== 0 || e.t !== "solo") continue;
      const own = r.first === 0 ? Math.ceil(e.turn / 2) : Math.floor(e.turn / 2);
      const name = defs.get(e.code)?.name ?? e.code;
      soloTiming[name] ??= [];
      const row = soloTiming[name].find((x) => x.turn === own);
      if (row) {
        row.winRate = (row.winRate * row.n + win) / (row.n + 1);
        row.n++;
      } else soloTiming[name].push({ turn: own, n: 1, winRate: win });
    }
  }
  for (const k of Object.keys(soloTiming)) soloTiming[k].sort((a, b) => a.turn - b.turn);
  const neverSolo: Record<string, { n: number; winRate: number }> = {};
  for (const [code, s] of legends) {
    const name = defs.get(code)?.name ?? code;
    if (!defs.get(code)?.goSolo) continue;
    const without = rs.filter((r) => !r.events.some((e) => e.p === 0 && e.t === "solo" && e.code === code));
    neverSolo[name] = { n: without.length, winRate: score(without) };
    void s;
  }
  return {
    legends: [...legends].map(([code, s]) => ({
      name: defs.get(code)?.name ?? code,
      calledGames: s.called,
      callWR: s.called ? s.callWins / s.called : 0,
      soloGames: s.soloN,
      soloWR: s.soloN ? s.soloWins / s.soloN : 0,
      avgSoloTurn: s.solo.length ? s.solo.reduce((a, b) => a + b, 0) / s.solo.length : 0,
    })),
    firstCall: [...firstCallBy].map(([code, f]) => ({ name: defs.get(code)?.name ?? code, n: f.n, winRate: f.w / f.n })),
    soloTiming,
    neverSolo,
    killTargets: [...killTargets].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([code, n]) => ({ name: defs.get(code)?.name ?? code, n })),
  };
}
