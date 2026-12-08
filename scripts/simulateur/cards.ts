// Effets des cartes du set « Welcome to Night City », codés d'après leur texte officiel (base locale).
// Les petits choix internes (quel Gig ajuster, quelle carte reprendre) suivent une heuristique simple ;
// les choix importants (cible, mode) sont proposés à l'IA comme options d'action.
import {
  available,
  callLegend,
  canCall,
  cardValue,
  cred,
  decreaseGig,
  def,
  defeatUnit,
  discardWorst,
  drawCards,
  equip,
  faceUpLegends,
  gearHosts,
  gigs8,
  hasTag,
  increaseBestGig,
  millTop,
  minGigs,
  nm,
  opp,
  pay,
  playChoices,
  readyEddies,
  resolvePlayed,
  say,
  setDie,
  spendUnit,
  swapGigs,
  trashToHand,
  unitPower,
  valuePairs,
  type PowerCtx,
} from "./engine";
import type { Choice, Die, GameState, GearInst, PlayerId, UnitInst } from "./types";

export type Source =
  | { kind: "unit"; u: UnitInst }
  | { kind: "gear"; gear: GearInst; host: UnitInst | null; slot: number | null }
  | { kind: "legend"; slot: number };

type G = GameState;
type P = PlayerId;

export type Ability = {
  cost: (g: G, p: P, s: Source) => number;
  quick?: boolean;
  /** Capacité sans {Spend} (rare). */
  noSpend?: boolean;
  usable?: (g: G, p: P, s: Source) => boolean;
  choices: (g: G, p: P, s: Source) => Choice[];
  run: (g: G, p: P, s: Source, c: Choice) => void;
};

export type Script = {
  cost?: (g: G, p: P) => number;
  choices?: (g: G, p: P) => Choice[];
  hosts?: (g: G, p: P) => Choice[];
  playable?: (g: G, p: P) => boolean;
  play?: (g: G, p: P, c: Choice, self: UnitInst | null) => void;
  canAttack?: (g: G, p: P, u: UnitInst) => boolean;
  unitsOnly?: (g: G, p: P, u: UnitInst) => boolean;
  attackReadyBlockers?: (g: G, p: P, u: UnitInst) => boolean;
  unblockable?: (g: G, p: P, u: UnitInst) => boolean;
  attack?: (g: G, p: P, u: UnitInst) => void;
  friendlyAttack?: (g: G, p: P, s: Source, u: UnitInst) => void;
  defeated?: (g: G, p: P, u: UnitInst) => void;
  call?: (g: G, p: P, slot: number) => void;
  ability?: Ability;
  selfPower?: (g: G, p: P, u: UnitInst, ctx: PowerCtx) => number;
  aura?: (g: G, p: P, s: Source, u: UnitInst, ctx: PowerCtx) => number;
  onSteal?: (g: G, p: P, s: Source, stealer: UnitInst, die: Die) => void;
  endTurn?: (g: G, p: P, s: Source) => void;
  startTurn?: (g: G, p: P, s: Source) => void;
  onSpent?: (g: G, p: P, s: Source) => void;
  onBlock?: (g: G, p: P, u: UnitInst) => void;
  friendlyBlock?: (g: G, p: P, s: Source, u: UnitInst) => void;
};

// ---------- Aides ----------

function byPowerDesc(g: G, p: P) {
  return (a: UnitInst, b: UnitInst) => unitPower(g, p, b) - unitPower(g, p, a);
}

/** Units adverses (les plus fortes d'abord) qui vérifient le filtre. */
function rivalUnits(g: G, p: P, filter: (u: UnitInst) => boolean = () => true): Choice[] {
  const r = opp(p);
  return g.players[r].field
    .filter(filter)
    .sort(byPowerDesc(g, r))
    .map((u) => ({ uid: u.uid, owner: r }));
}

function friendlyUnits(g: G, p: P, filter: (u: UnitInst) => boolean = () => true): Choice[] {
  return g.players[p].field
    .filter(filter)
    .sort(byPowerDesc(g, p))
    .map((u) => ({ uid: u.uid, owner: p }));
}

function unitOf(g: G, p: P, uid: number | undefined) {
  return uid === undefined ? undefined : g.players[p].field.find((u) => u.uid === uid);
}

function rivalPower(g: G, p: P, u: UnitInst) {
  return unitPower(g, opp(p), u);
}

/** Défait la Unit adverse choisie (si elle est toujours là). */
function killRival(g: G, p: P, uid: number | undefined) {
  if (uid !== undefined) defeatUnit(g, opp(p), uid, p);
}

function bottomDeckUnit(g: G, owner: P, uid: number | undefined) {
  const ps = g.players[owner];
  const i = ps.field.findIndex((u) => u.uid === uid);
  if (i < 0) return;
  const [u] = ps.field.splice(i, 1);
  for (const gear of u.gear) ps.trash.push(gear.code);
  if (u.legendSlot !== null) ps.legends[u.legendSlot].zone = "removed";
  else ps.deck.unshift(u.code);
  say(g, `${nm(g, u.code)} (J${owner}) est remis sous le deck`);
}

/** Joue gratuitement une carte depuis la main ou la défausse, avec son premier choix (le meilleur par construction). */
function playFree(g: G, p: P, code: string, from: "hand" | "trash" | "none", bottomAfter = false): UnitInst | null {
  const ps = g.players[p];
  const zone = from === "hand" ? ps.hand : from === "trash" ? ps.trash : null;
  if (zone) {
    const i = zone.lastIndexOf(code);
    if (i < 0) return null;
    zone.splice(i, 1);
  }
  const choices = playChoices(g, p, code);
  if (choices.length === 0) {
    ps.trash.push(code);
    return null;
  }
  const before = new Set(ps.field.map((u) => u.uid));
  resolvePlayed(g, p, code, choices[0]);
  if (bottomAfter && def(g, code).type === "Program") {
    const t = ps.trash.lastIndexOf(code);
    if (t >= 0) ps.trash.splice(t, 1);
    ps.deck.unshift(code);
  }
  return ps.field.find((u) => !before.has(u.uid)) ?? null;
}

function topCards(g: G, p: P, n: number) {
  const deck = g.players[p].deck;
  return deck.splice(Math.max(0, deck.length - n), n).reverse();
}

function bottom(g: G, p: P, cards: string[]) {
  g.players[p].deck.unshift(...cards);
}

/** Regarde n cartes, en prend jusqu'à k qui vérifient le filtre (les meilleures), remet le reste dessous. */
function searchTop(g: G, p: P, n: number, k: number, filter: (code: string) => boolean) {
  const seen = topCards(g, p, n);
  const ok = seen.filter(filter).sort((a, b) => cardValue(g, b) - cardValue(g, a));
  const take = ok.slice(0, k);
  for (const c of take) seen.splice(seen.indexOf(c), 1);
  g.players[p].hand.push(...take);
  bottom(g, p, seen);
}

/** Meule n cartes et en reprend une du type voulu. */
function millAndTake(g: G, p: P, n: number, filter: (code: string) => boolean) {
  const milled = millTop(g, p, n).filter(filter).sort((a, b) => cardValue(g, b) - cardValue(g, a));
  if (milled.length > 0) trashToHand(g, p, milled[0]);
  return milled[0] ?? null;
}

function ofType(g: G, type: string) {
  return (code: string) => def(g, code).type === type;
}

function rivalDiscard(g: G, p: P, n: number) {
  const r = opp(p);
  const hand = g.players[r].hand;
  for (let i = 0; i < n && hand.length > 0; i++) {
    const j = Math.floor(g.rng() * hand.length);
    g.players[r].trash.push(...hand.splice(j, 1));
  }
}

function isMyTurn(g: G, p: P) {
  return g.active === p && !g.attack;
}

/** Unit attaquante adverse pendant une réaction, sinon null. */
function attackerOf(g: G, p: P): UnitInst | null {
  if (!g.attack || g.attack.attacker === p) return null;
  return g.players[opp(p)].field.find((u) => u.uid === g.attack?.unitUid) ?? null;
}

/** Unit alliée qui combat pendant l'attaque adverse (cible ou bloqueur). */
function defenderOf(g: G, p: P): UnitInst | null {
  if (!g.attack || g.attack.attacker === p || g.attack.targetUid === null) return null;
  return unitOf(g, p, g.attack.targetUid) ?? null;
}

/** Ajuste de 1 un Gig allié pour créer des valeurs différentes (Afterparty, Faceplate). */
function adjustForDistinct(g: G, p: P) {
  const ps = g.players[p];
  const seen = new Map<number, number>();
  ps.gigs.forEach((d, i) => {
    if (seen.has(d.value)) {
      const values = new Set(ps.gigs.map((x) => x.value));
      if (d.value < d.sides && !values.has(d.value + 1)) setDie(g, p, i, d.value + 1, p);
      else if (d.value > 1 && !values.has(d.value - 1)) setDie(g, p, i, d.value - 1, p);
    } else seen.set(d.value, i);
  });
  if (new Set(ps.gigs.map((x) => x.value)).size === ps.gigs.length) increaseBestGig(g, p, 1);
}

function distinctValues(g: G, p: P) {
  return new Set(g.players[p].gigs.map((d) => d.value)).size;
}

/** Options « régler un Gig à la valeur d'un autre » (Padre : entre joueurs différents ; Peace Offering : libre). */
function setGigChoices(g: G, p: P, crossOnly: boolean): Choice[] {
  const out: Choice[] = [];
  const seen = new Set<string>();
  const all: { owner: P; gig: number; value: number }[] = [];
  for (const o of [0, 1] as P[]) g.players[o].gigs.forEach((d, i) => all.push({ owner: o, gig: i, value: d.value }));
  for (const t of all) {
    const d = g.players[t.owner].gigs[t.gig];
    for (const s of all) {
      if (s === t || s.value === t.value) continue;
      if (crossOnly && s.owner === t.owner) continue;
      const v = Math.min(d.sides, s.value);
      if (v === t.value) continue;
      // Utile seulement : monter un Gig allié ou baisser un Gig adverse (ou créer une paire alliée).
      const up = t.owner === p && v > t.value;
      const down = t.owner !== p && v < t.value;
      const pair = t.owner === p && g.players[p].gigs.some((x, i) => i !== t.gig && x.value === v);
      if (!up && !down && !pair) continue;
      const key = `${t.owner}-${t.gig}-${v}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ owner: t.owner, gig: t.gig, value: v });
    }
  }
  return out;
}

function applySetGig(g: G, p: P, c: Choice) {
  if (c.owner === undefined || c.gig === undefined || c.value === undefined) return;
  if (!g.players[c.owner].gigs[c.gig]) return;
  setDie(g, c.owner, c.gig, c.value, p);
}

const modes = (...m: number[]): Choice[] => m.map((mode) => ({ mode }));

function hostOf(s: Source): UnitInst | null {
  return s.kind === "gear" ? s.host : s.kind === "unit" ? s.u : null;
}

function readySource(g: G, p: P, s: Source) {
  if (s.kind === "gear") {
    if (s.host) s.host.spent = false;
    else if (s.slot !== null) g.players[p].legends[s.slot].spent = false;
  }
}

// ---------- Scripts ----------

export const SCRIPTS: Record<string, Script> = {
  // ===== Bleu =====
  "cb-tetratronic-rippler": {
    onSpent: (g, p) => {
      const deck = g.players[p].deck;
      const top = deck[deck.length - 1];
      if (top && cardValue(g, top) < 3) millTop(g, p, 1);
    },
  },
  "cb-dying-night-v-s-pistol": {
    attack: (g, p) => decreaseGig(g, p, 2, false),
    endTurn: (g, p, s) => {
      const h = hostOf(s);
      if (h && def(g, h.code).name === "V") readyEddies(g, p, 2);
    },
  },
  "cb-netwatch-netdriver": { onSpent: (g, p) => drawCards(g, p, 1) },
  "cb-alt-cunningham-soulkiller-architect": {
    ability: {
      cost: () => 0,
      usable: (g, p) => g.players[p].hand.some(ofType(g, "Program")) || g.players[p].trash.some(ofType(g, "Program")),
      choices: (g, p) => {
        const out: Choice[] = [];
        if (minGigs(g.players[p]) > 0 && g.players[p].hand.some(ofType(g, "Program"))) out.push({ mode: 0 });
        const seen = new Set<string>();
        for (const code of g.players[p].trash) {
          if (seen.has(code) || def(g, code).type !== "Program") continue;
          seen.add(code);
          const cost = def(g, code).cost ?? 0;
          if (available(g, p) - 1 >= cost + 1 && playChoices(g, p, code).length > 0) out.push({ mode: 1, code });
        }
        return out;
      },
      run: (g, p, _s, c) => {
        if (c.mode === 0) {
          g.players[p].nextProgramDiscount = true;
          return;
        }
        if (!c.code || !pay(g, p, 1 + (def(g, c.code).cost ?? 0))) return;
        playFree(g, p, c.code, "trash", true);
      },
    },
  },
  "cb-evelyn-parker-beautiful-enigma": {
    onSteal: (g, p, _s, u) => {
      if (hasTag(g, u.code, "CORPO") || hasTag(g, u.code, "GANGER")) readyEddies(g, p, 1);
    },
  },
  "cb-judy-a-lvarez-braindance-maestro": {
    ability: {
      cost: () => 0,
      choices: () => [{}],
      run: (g, p) => {
        const [c] = millTop(g, p, 1);
        if (c && def(g, c).type === "Program") trashToHand(g, p, c);
      },
    },
  },
  "cb-wakako-okada-peace-and-harmony": {
    call: (g, p) => {
      const a = attackerOf(g, p);
      if (a) a.tmpPower -= 2;
      else drawCards(g, p, 1);
    },
    ability: { cost: () => 0, choices: () => [{}], run: (g, p) => decreaseGig(g, p, 2, false) },
  },
  "cb-lucyna-kushinada-fresh-beginnings": {
    call: (g, p) => drawCards(g, p, minGigs(g.players[p]) >= 2 ? 2 : 1),
  },
  "cb-sasha-yakovleva-won-t-let-you-down": {
    attack: (g, p, u) => {
      const c = g.players[p].deck.pop();
      if (!c) return;
      g.players[p].hand.push(c);
      u.tmpPower += def(g, c).cost ?? 0;
    },
    defeated: (g, p) => rivalDiscard(g, p, 1),
  },
  "cb-floor-it": {
    choices: (g, p) => {
      const a = attackerOf(g, p);
      if (a) return [{ uid: a.uid, owner: opp(p) }];
      const r = rivalUnits(g, p);
      return r.length ? r.slice(0, 1) : [{}];
    },
    play: (g, p, c) => {
      const u = unitOf(g, opp(p), c.uid);
      if (u) u.tmpPower -= 1;
      drawCards(g, p, 1);
    },
  },
  "cb-trust-no-one": {
    play: (g, p) => {
      decreaseGig(g, p, 3, true);
      if (minGigs(g.players[p]) > 0) drawCards(g, p, 1);
    },
  },
  "cb-reboot-optics": {
    playable: () => false,
    choices: (g, p) => (defenderOf(g, p) ? [{}] : []),
    play: (g, p) => {
      g.players[p].rebootOptics = true;
    },
  },
  "cb-three-mouths-one-desire": {
    play: (g, p) => searchTop(g, p, 3, 1 + minGigs(g.players[p]), () => true),
  },
  "cb-chrome-reverie": {
    choices: (g, p) => rivalUnits(g, p, (u) => !u.noAttack),
    play: (g, p, c) => {
      const u = unitOf(g, opp(p), c.uid);
      if (u) u.noAttack = true;
      if (minGigs(g.players[p]) > 0) callLegend(g, p, true);
    },
  },
  "cb-nocturne-op55-n1": {
    cost: (g, p) => (g.players[p].fixer.length === 0 ? 1 : 3),
    choices: (g, p) => {
      const out = modes(0);
      for (const r of rivalUnits(g, p, (u) => !u.noAttack)) out.push({ mode: 1, uid: r.uid });
      if (g.players[p].legends.some((l) => l.zone === "area" && l.faceUp && def(g, l.code).goSolo)) out.push({ mode: 2 });
      return out;
    },
    play: (g, p, c) => {
      if (c.mode === 0) drawCards(g, p, 2);
      else if (c.mode === 1) {
        const u = unitOf(g, opp(p), c.uid);
        if (u) u.noAttack = true;
      } else g.players[p].goSoloDiscount = 2;
    },
  },
  "cb-pyramid-song": {
    choices: (g, p) => {
      const out: Choice[] = [];
      for (const r of rivalUnits(g, p)) out.push({ mode: 0, uid: r.uid });
      for (const r of rivalUnits(g, p, (u) => rivalPower(g, p, u) === 0)) out.push({ mode: 1, uid: r.uid });
      return out;
    },
    play: (g, p, c) => {
      const both = g.players[p].gigs.some((d) => d.sides === 4 && d.value === 1);
      const u = unitOf(g, opp(p), c.uid);
      if (!u) return;
      if (c.mode === 0 || both) u.tmpPower -= 4;
      if (c.mode === 1 || (both && rivalPower(g, p, u) === 0)) bottomDeckUnit(g, opp(p), u.uid);
    },
  },
  "cb-unlikely-bond": {
    playable: (g, p) => g.players[p].field.some((u) => !u.spent),
    choices: (g, p) => rivalUnits(g, p, (u) => u.spent),
    play: (g, p, c) => {
      const mine = g.players[p].field.filter((u) => !u.spent).sort((a, b) => unitPower(g, p, a) - unitPower(g, p, b))[0];
      if (!mine) return;
      bottomDeckUnit(g, p, mine.uid);
      bottomDeckUnit(g, opp(p), c.uid);
    },
  },
  "cb-les-e-le-mens": {
    choices: (g, p) => {
      const r = rivalUnits(g, p);
      if (r.length === 0) return [];
      const low = Math.min(...g.players[opp(p)].field.map((u) => rivalPower(g, p, u)));
      return r.filter((c) => rivalPower(g, p, unitOf(g, opp(p), c.uid) as UnitInst) === low);
    },
    play: (g, p, c) => bottomDeckUnit(g, opp(p), c.uid),
  },
  "cb-towerfall": {
    choices: (g, p) => (g.players[opp(p)].field.length ? modes(0, 1) : []),
    play: (g, p, c) => {
      const both = cred(g.players[p]) < cred(g.players[opp(p)]);
      if (c.mode === 0 || both) for (const u of g.players[opp(p)].field) u.tmpPower -= 5;
      if (c.mode === 1 || both)
        for (const u of g.players[opp(p)].field.slice()) if (rivalPower(g, p, u) === 0) bottomDeckUnit(g, opp(p), u.uid);
    },
  },
  "cb-evelyn-parker-scheming-siren": {
    attack: (g, p) => {
      drawCards(g, p, 1);
      if (cred(g.players[p]) > cred(g.players[opp(p)])) discardWorst(g, p, 1);
    },
  },
  "cb-jacked-in-voodoo-boy": { canAttack: (g, p) => g.players[p].playedProgramThisTurn },
  "cb-delamain-rideshare-ai": { play: (g, p) => drawCards(g, p, 2) },
  "cb-misty-olszewski-mender-of-broken-spirits": {
    canAttack: () => false,
    endTurn: (g, p) => {
      const ps = g.players[p];
      const counts = { Unit: 0, Gear: 0, Program: 0 } as Record<string, number>;
      for (const c of ps.deck) counts[def(g, c).type]++;
      const want = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
      const top = ps.deck.pop();
      if (!top) return;
      if (def(g, top).type === want) {
        ps.hand.push(top);
        readyEddies(g, p, 1);
      } else ps.trash.push(top);
    },
  },
  "cb-mox-inciters": {
    choices: (g, p) => {
      const r = rivalUnits(g, p).reverse();
      return r.length ? r.slice(0, 1) : [{}];
    },
    play: (g, p, c) => {
      const u = unitOf(g, opp(p), c.uid);
      if (u) u.mustAttack = true;
    },
  },
  "cb-delamain-cab": {
    endTurn: (g, p, s) => {
      if (s.kind === "unit" && s.u.stoleThisTurn) readyEddies(g, p, 1);
    },
  },
  "cb-hacked-corpo": { play: (g, p) => void millAndTake(g, p, 3, ofType(g, "Program")) },
  "cb-rita-wheeler-no-stupid-questions": {
    onSpent: (g, p, s) => {
      if (s.kind !== "unit" || s.u.firstSpendDone) return;
      s.u.firstSpendDone = true;
      drawCards(g, p, 1);
      discardWorst(g, p, 1);
    },
  },
  "cb-westbrook-netrunner": {
    play: (g, p) => {
      g.players[p].westbrook = true;
    },
  },
  "cb-lizzy-wizzy-delicate-weapon": {
    play: (g, p) => {
      const ps = g.players[p];
      const pool = [...ps.hand.map((code) => ({ code, from: "hand" as const })), ...ps.trash.map((code) => ({ code, from: "trash" as const }))]
        .filter(({ code }) => def(g, code).type === "Program" && (def(g, code).cost ?? 0) <= 3 && playChoices(g, p, code).length > 0)
        .sort((a, b) => (def(g, b.code).cost ?? 0) - (def(g, a.code).cost ?? 0));
      if (pool[0]) playFree(g, p, pool[0].code, pool[0].from, true);
    },
  },
  "cb-maman-brigitte-spirit-of-death": {
    choices: (g, p) => {
      const programs = g.players[p].hand.filter(ofType(g, "Program")).length;
      const targets = programs >= 2 ? rivalUnits(g, p, (u) => u.gear.length === 0) : [];
      return [...targets, {}];
    },
    play: (g, p, c) => {
      if (c.uid === undefined) return;
      const ps = g.players[p];
      for (let k = 0; k < 2; k++) {
        const progs = ps.hand.filter(ofType(g, "Program")).sort((a, b) => cardValue(g, a) - cardValue(g, b));
        ps.trash.push(...ps.hand.splice(ps.hand.indexOf(progs[0]), 1));
      }
      bottomDeckUnit(g, opp(p), c.uid);
    },
  },
  "cb-modded-muramasa": {
    endTurn: (g, p, s) => {
      if (s.kind === "unit" && cred(g.players[p]) < cred(g.players[opp(p)])) s.u.spent = false;
    },
  },
  "cb-mt0d12-flathead": { unblockable: (g, p) => cred(g.players[p]) < cred(g.players[opp(p)]) },
  "cb-rogue-amendiares-queen-of-the-afterlife": {
    onSteal: (g, p, s, stealer, die) => {
      if (s.kind !== "unit" || stealer === s.u || g.players[p].rogueStealBonusDone) return;
      if (die.value < unitPower(g, p, stealer, { attacking: true })) {
        g.players[p].rogueStealBonusDone = true;
        readyEddies(g, p, 2);
      }
    },
    ability: {
      cost: () => 2,
      quick: true,
      choices: (g, p) => {
        const a = attackerOf(g, p);
        return a ? [{ uid: a.uid }] : [];
      },
      run: (g, p, s, c) => {
        const u = unitOf(g, opp(p), c.uid);
        if (u && s.kind === "unit") u.tmpPower -= unitPower(g, p, s.u);
      },
    },
  },
  "cb-judy-a-lvarez-nothing-to-doubt": {
    ability: {
      cost: () => 1,
      choices: () => [{}],
      run: (g, p) => {
        const c = g.players[p].deck.pop();
        if (!c) return;
        if (def(g, c).type !== "Legend" && playChoices(g, p, c).length > 0) playFree(g, p, c, "none");
        else g.players[p].hand.push(c);
      },
    },
  },
  "cb-modded-kusanagi": {
    endTurn: (g, p, s) => {
      if (s.kind !== "unit") return;
      const ps = g.players[p];
      const i = ps.field.indexOf(s.u);
      if (i < 0) return;
      ps.field.splice(i, 1);
      for (const gear of s.u.gear) ps.trash.push(gear.code);
      ps.hand.push(s.u.code);
    },
  },
  "cb-placide-voodoo-sentinel": {
    choices: (g, p) => (g.players[p].hand.some(ofType(g, "Program")) ? [...rivalUnits(g, p), {}] : [{}]),
    play: (g, p, c) => placide(g, p, c.uid),
    attack: (g, p) => {
      const t = rivalUnits(g, p)[0];
      if (t) placide(g, p, t.uid);
    },
  },

  // ===== Vert =====
  "cb-sandevistan": { endTurn: (g, p, s) => readySource(g, p, s) },
  "cb-overwatch-panam-s-gift": {
    ability: {
      cost: () => 1,
      quick: true,
      choices: (g, p) => {
        const maxCost = Math.max(-1, ...g.players[p].hand.map((c) => def(g, c).cost ?? 0));
        return rivalUnits(g, p, (u) => u.spent && (def(g, u.code).cost ?? 0) <= maxCost);
      },
      run: (g, p, _s, c) => {
        const t = unitOf(g, opp(p), c.uid);
        if (!t) return;
        const need = def(g, t.code).cost ?? 0;
        const hand = g.players[p].hand;
        const options = hand.filter((x) => (def(g, x).cost ?? 0) >= need).sort((a, b) => cardValue(g, a) - cardValue(g, b));
        if (!options[0]) return;
        g.players[p].trash.push(...hand.splice(hand.indexOf(options[0]), 1));
        killRival(g, p, t.uid);
      },
    },
  },
  "cb-zetatech-berserk": { cost: (g, p) => Math.max(1, 6 - faceUpLegends(g.players[p])) },
  "cb-goro-takemura-vengeful-bodyguard": {
    ability: {
      cost: () => 1,
      quick: true,
      choices: (g, p) => (g.attack && g.attack.attacker !== p ? friendlyUnits(g, p, (u) => !u.spent && (def(g, u.code).cost ?? 0) <= 4) : []),
      run: (g, p, _s, c) => {
        const u = unitOf(g, p, c.uid);
        if (!u) return;
        u.tmpBlocker = true;
        if (valuePairs(g.players[p]) > 0) u.tmpPower += 1;
      },
    },
    friendlyBlock: (g, p) => {
      if (g.players[p].hand.length >= 2) {
        discardWorst(g, p, 1);
        drawCards(g, p, 1);
      }
    },
  },
  "cb-hanako-arasaka-daughter-of-the-emperor": {
    ability: { cost: () => 0, choices: () => [{}], run: (g, p) => swapGigs(g, p, p) },
    startTurn: (g, p) => drawCards(g, p, valuePairs(g.players[p])),
  },
  "cb-padre-man-of-the-cross": {
    call: (g, p) => {
      const targets = rivalUnits(g, p, (u) => !u.spent);
      if (isMyTurn(g, p) && targets.length > 0 && g.players[p].field.some((u) => !u.spent && !u.lag)) {
        const u = unitOf(g, opp(p), targets[0].uid);
        if (u) spendUnit(g, opp(p), u);
      } else drawCards(g, p, 1);
    },
    ability: { cost: () => 0, choices: (g, p) => setGigChoices(g, p, true), run: (g, p, _s, c) => applySetGig(g, p, c) },
  },
  "cb-saburo-arasaka-stubborn-patriarch": {
    aura: (g, _p, _s, u, ctx) => (ctx.attacking && hasTag(g, u.code, "ARASAKA") ? 1 : 0),
  },
  "cb-peace-offering": {
    choices: (g, p) => setGigChoices(g, p, false),
    play: (g, p, c) => {
      applySetGig(g, p, c);
      if (valuePairs(g.players[p]) > 0) drawCards(g, p, 1);
    },
  },
  "cb-synapse-burnout": {
    choices: (g, p) => {
      const d = defenderOf(g, p);
      if (d) return [{ uid: d.uid }];
      return friendlyUnits(g, p, (u) => !u.spent && (!u.lag || u.adrenaline || u.legendSlot !== null || u.canAttackUnitsNow)).slice(0, 2);
    },
    play: (g, p, c) => {
      const u = unitOf(g, p, c.uid);
      if (u) u.fightBonus += faceUpLegends(g.players[p]);
    },
  },
  "cb-corporate-surveillance": {
    choices: (g, p) => rivalUnits(g, p, (u) => !u.spent && (def(g, u.code).cost ?? 0) <= 4),
    play: (g, p, c) => {
      const u = unitOf(g, opp(p), c.uid);
      if (u) spendUnit(g, opp(p), u);
    },
  },
  "cb-fool-on-the-hill": { play: (g, p) => drawCards(g, p, 2) },
  "cb-take-control": {
    playable: () => false,
    choices: (g, p) => (g.attack && g.attack.attacker !== p && g.attack.targetUid === null ? [{}] : []),
    play: (g, p) => {
      if (!g.attack) return;
      g.attack.stealMinus += 1;
      const a = attackerOf(g, p);
      if (a && ["AI", "DRONE", "VEHICLE"].some((t) => hasTag(g, a.code, t))) drawCards(g, p, 1);
    },
  },
  "cb-memory-relapse": {
    choices: (g, p) => rivalUnits(g, p, (u) => !u.noReady),
    play: (g, p, c) => {
      const u = unitOf(g, opp(p), c.uid);
      if (u) {
        if (!u.spent) spendUnit(g, opp(p), u);
        u.noReady = true;
      }
      if (cred(g.players[p]) % 2 === 0) drawCards(g, p, 1);
    },
  },
  "cb-we-gotta-live-together": {
    cost: (g, p) => (g.players[opp(p)].gigs.length - g.players[p].gigs.length >= 2 ? 3 : 5),
    play: (g, p) => {
      const ps = g.players[p];
      for (let k = 0; k < 2; k++) {
        const units = ps.trash.filter((c) => def(g, c).type === "Unit" && (def(g, c).cost ?? 0) <= 3).sort((a, b) => cardValue(g, b) - cardValue(g, a));
        if (units[0]) playFree(g, p, units[0], "trash");
      }
    },
  },
  "cb-wild-in-the-streets": { choices: (g, p) => rivalUnits(g, p, (u) => u.spent), play: (g, p, c) => killRival(g, p, c.uid) },
  "cb-don-t-fear-the-reaper": {
    choices: (g, p) => rivalUnits(g, p),
    play: (g, p, c) => {
      for (const u of g.players[opp(p)].field) if (!u.spent) spendUnit(g, opp(p), u);
      killRival(g, p, c.uid);
    },
  },
  "cb-corpo-security": { canAttack: () => false },
  "cb-tyger-s-whisper": { play: (g, p) => callLegend(g, p, true) },
  "cb-field-operator": {
    play: (g, p) => {
      if (cred(g.players[p]) % 2 === 0) drawCards(g, p, 1);
    },
  },
  "cb-maxtac-squadron": {
    endTurn: (g, p, s) => {
      if (s.kind !== "unit" || !s.u.spent) return;
      const l = g.players[p].legends.find((x) => x.zone === "area" && x.faceUp && x.spent);
      if (l) l.spent = false;
    },
  },
  "cb-valentino-street-racer": {
    choices: (g, p) => [...friendlyUnits(g, p, (u) => u.lag && !u.adrenaline && (def(g, u.code).cost ?? 0) <= 5), {}],
    play: (g, p, c, self) => {
      const u = unitOf(g, p, c.uid);
      if (u && u !== self) u.adrenaline = true;
    },
  },
  "cb-goro-takemura-losing-his-way": {
    attack: (g, p, u) => {
      if (g.players[p].legends.every((l) => l.faceUp || l.zone === "removed")) u.tmpPower += 5;
    },
  },
  "cb-pacifica-netrunner": {
    choices: (g, p) => (cred(g.players[p]) % 2 === 0 ? [...rivalUnits(g, p, (u) => u.spent), {}] : [{}]),
    play: (g, p, c) => {
      const u = unitOf(g, opp(p), c.uid);
      if (u) u.noReady = true;
    },
  },
  "cb-pepe-najarro-working-doubles": {
    attack: (g, p) => {
      if (valuePairs(g.players[p]) === 0) return;
      let n = 0;
      for (const l of g.players[p].legends) {
        if (n < 2 && l.zone === "area" && l.spent && hasTag(g, l.code, "MERC")) {
          l.spent = false;
          n++;
        }
      }
    },
  },
  "cb-maxtac-av": {
    choices: () => [{ mode: 1 }, {}],
    play: (g, p, c) => {
      if (c.mode === 1) swapGigs(g, p, p);
    },
  },
  "cb-wraith-marauders": {
    onSteal: (g, p, s, stealer, die) => {
      if (s.kind !== "unit" || stealer !== s.u) return;
      const u = g.players[p].field.find((x) => x !== s.u && x.spent && unitPower(g, p, x) === die.value);
      if (u) u.spent = false;
    },
  },
  "cb-nadia-fighting-through-grief": {
    play: (g, p, _c, self) => {
      if (self && g.players[opp(p)].gigs.length > g.players[p].gigs.length) self.adrenaline = true;
    },
  },
  "cb-panam-palmer-strength-through-family": {
    play: (g, p) => callLegend(g, p, true),
    startTurn: (g, p) => callLegend(g, p, true),
    attack: (g, p) => {
      if (g.players[p].hand.length === 0) return;
      discardWorst(g, p, 1);
      drawCards(g, p, faceUpLegends(g.players[p]));
    },
  },
  "cb-maxtac-heavy": { cost: (g, p) => Math.max(1, 7 - g.players[opp(p)].field.length) },
  "cb-sandayu-oda-hanako-s-guardian": {
    play: (g, p, _c, self) => {
      if (self) self.canAttackUnitsNow = true;
      for (let k = 0; k < valuePairs(g.players[p]); k++) {
        const t = rivalUnits(g, p, (u) => !u.spent)[0];
        const u = unitOf(g, opp(p), t?.uid);
        if (u) spendUnit(g, opp(p), u);
      }
    },
  },
  "cb-saul-bright-stormrider": {
    aura: (_g, _p, s, u, ctx) => (ctx.attacking && s.kind === "unit" && s.u !== u ? 2 : 0),
    endTurn: (g, p) => {
      let n = 0;
      for (const u of g.players[p].field) {
        if (n < 3 && u.spent) {
          u.spent = false;
          n++;
        }
      }
    },
  },

  // ===== Rouge =====
  "cb-arasaka-emergency-radioport": {
    onSpent: (g, p) => {
      const ps = g.players[p];
      if (!canCall(g, p)) return;
      const down = ps.legends.map((l, i) => ({ l, i })).filter(({ l }) => l.zone === "area" && !l.faceUp);
      const pick = down[Math.floor(g.rng() * down.length)];
      if (pick && (hasTag(g, pick.l.code, "ARASAKA") || def(g, pick.l.code).goSolo)) callLegend(g, p, true, pick.i);
    },
  },
  "cb-dexter-deshawn-off-the-grid": {
    call: (g, p) => {
      const mine = g.players[p].field.filter((u) => !u.spent && !u.lag);
      if (isMyTurn(g, p) && mine.length > 0) mine[0].tmpPower += 2;
      else {
        const d = defenderOf(g, p);
        if (d) d.tmpPower += 2;
        else drawCards(g, p, 1);
      }
    },
    ability: { cost: () => 0, choices: () => [{}], run: (g, p) => increaseBestGig(g, p, 2) },
  },
  "cb-johnny-silverhand-rocking-renegade": {
    ability: {
      cost: (g, p) => Math.max(0, 2 - gigs8(g.players[p])),
      choices: (g, p) => (g.players[opp(p)].field.some((u) => u.spent) ? friendlyUnits(g, p, (u) => u.lag && !u.spent) : []),
      run: (g, p, _s, c) => {
        const u = unitOf(g, p, c.uid);
        if (!u) return;
        u.canAttackUnitsNow = true;
        if (hasTag(g, u.code, "ROCKER")) u.tmpPower += 2;
      },
    },
  },
  "cb-yorinobu-arasaka-embracing-destruction": {
    friendlyAttack: (g, p, _s, u) => {
      const ps = g.players[p];
      if (ps.firstArasakaAttackDone || !hasTag(g, u.code, "ARASAKA")) return;
      ps.firstArasakaAttackDone = true;
      drawCards(g, p, 1);
      if (cred(ps) < 20) discardWorst(g, p, 1);
    },
  },
  "cb-v-streetkid": {
    call: (g, p) => {
      millTop(g, p, 3);
      const bd = g.players[p].trash.filter((c) => def(g, c).type === "Program" && hasTag(g, c, "BRAINDANCE"));
      if (bd.length) trashToHand(g, p, bd.sort((a, b) => cardValue(g, b) - cardValue(g, a))[0]);
    },
  },
  "cb-royce-psycho-on-the-edge": {
    selfPower: (g, p, u) => (g.active === p ? 2 * u.gear.length : 0),
  },
  "cb-adam-smasher-ender-of-legends": {
    play: (g, p) => {
      const t = rivalUnits(g, p)[0];
      if (t) killRival(g, p, t.uid);
    },
  },
  "cb-all-is-lost": { play: (g, p) => void millAndTake(g, p, 3, ofType(g, "Unit")) },
  "cb-detonate": {
    choices: (g, p) => {
      const out: Choice[] = [];
      for (const u of g.players[opp(p)].field) for (const gear of u.gear) if (def(g, gear.code).power <= 2) out.push({ uid: u.uid, code: gear.code });
      return out;
    },
    play: (g, p, c) => {
      const u = unitOf(g, opp(p), c.uid);
      const i = u ? u.gear.findIndex((x) => x.code === c.code) : -1;
      if (!u || i < 0) return;
      const [gear] = u.gear.splice(i, 1);
      g.players[opp(p)].trash.push(gear.code);
    },
  },
  "cb-industrial-assembly": {
    play: (g, p) => {
      increaseBestGig(g, p, 4);
      if (gigs8(g.players[p]) > 0) drawCards(g, p, 1);
    },
  },
  "cb-appetite-for-destruction": {
    play: (g, p) => {
      g.players[p].appetite = true;
    },
  },
  "cb-bonnie-and-clyde": {
    choices: (g, p) => rivalUnits(g, p, (u) => rivalPower(g, p, u) <= 4),
    play: (g, p, c) => {
      killRival(g, p, c.uid);
      if (g.players[opp(p)].gigs.length - g.players[p].gigs.length >= 2) {
        const t = rivalUnits(g, p, (u) => rivalPower(g, p, u) <= 4)[0];
        if (t) killRival(g, p, t.uid);
      }
    },
  },
  "cb-over-the-edge": {
    choices: (g, p) => {
      const d20 = g.players[p].gigs.find((d) => d.sides === 20);
      return d20 ? rivalUnits(g, p, (u) => rivalPower(g, p, u) <= d20.value) : [];
    },
    play: (g, p, c) => killRival(g, p, c.uid),
  },
  "cb-gunpoint-diplomacy": {
    choices: (g, p) => friendlyUnits(g, p, (u) => !u.spent),
    play: (g, p, c) => {
      const u = unitOf(g, p, c.uid);
      if (!u) return;
      if (cred(g.players[p]) < cred(g.players[opp(p)])) {
        // L'adversaire choisit l'effet le moins gênant pour lui : le bonus de puissance seul.
        u.tmpPower += 3;
        return;
      }
      u.attackReady = true;
      u.tmpPower += 3;
    },
  },
  "cb-shattered-memories": {
    play: (g, p) => {
      let total = 0;
      for (const o of [p, opp(p)] as P[]) {
        const ps = g.players[o];
        total += ps.hand.length;
        ps.trash.push(...ps.hand);
        ps.hand = [];
        drawCards(g, o, 5);
      }
      if (g.players[p].gigs.some((d) => d.value === total)) drawCards(g, p, 2);
    },
  },
  "cb-carnage-at-the-colosseum": {
    cost: (g, p) => Math.max(1, 6 - gigs8(g.players[p])),
    choices: (g, p) => {
      const best = Math.max(-1, ...g.players[p].field.map((u) => unitPower(g, p, u)));
      return rivalUnits(g, p, (u) => rivalPower(g, p, u) < best);
    },
    play: (g, p, c) => killRival(g, p, c.uid),
  },
  "cb-japantown-jonin": {
    choices: (g, p) => [...friendlyUnits(g, p, (u) => !u.spent && !u.lag).slice(0, 2), {}],
    play: (g, p, c) => {
      const u = unitOf(g, p, c.uid);
      if (u) u.tmpPower += 2;
    },
  },
  "cb-ruthless-lowlife": { unitsOnly: () => true },
  "cb-la-llorona-ghost-of-the-past": { onBlock: (g, p) => increaseBestGig(g, p, 3) },
  "cb-swordwise-huscle": {
    attack: (g, p, u) => {
      if (unitPower(g, p, u, { attacking: true }) >= 5) drawCards(g, p, 1);
    },
  },
  "cb-valentino-guerrera": { attackReadyBlockers: (g, p) => cred(g.players[p]) > cred(g.players[opp(p)]) },
  "cb-6th-street-recruits": {
    onSteal: (g, p, _s, _u, die) => {
      if (die.sides === 6) increaseBestGig(g, p, 6);
    },
  },
  "cb-kerry-eurodyne-the-last-rockerboy": {
    ability: { cost: () => 0, usable: (g, p) => gigs8(g.players[p]) > 0, choices: () => [{}], run: (g, p) => drawCards(g, p, 2) },
  },
  "cb-meredith-stout-stone-cold-corpo": {
    selfPower: (_g, _p, _u, ctx) => (ctx.vs && ctx.vs.legendSlot !== null ? 2 : 0),
  },
  "cb-chrome-fang": {
    play: (g, p) => {
      g.players[p].chromeFang = true;
    },
  },
  "cb-el-sombrero-n-la-venganza-lenta": {
    attack: (g, p, u) => {
      if (available(g, p) < 2 || g.players[p].gigs.length === 0) return;
      pay(g, p, 2);
      u.tmpPower += Math.max(...g.players[p].gigs.map((d) => d.value));
    },
  },
  "cb-royce-don-t-call-me-simon": {
    choices: (g, p) => {
      const max = cred(g.players[p]) > cred(g.players[opp(p)]) ? 3 : 2;
      const r = rivalUnits(g, p, (u) => rivalPower(g, p, u) <= max);
      return r.length ? r : [{}];
    },
    play: (g, p, c) => killRival(g, p, c.uid),
  },
  "cb-screw-lovelorn-fool": {
    defeated: (g, p, u) => {
      const units = g.players[p].trash.filter((c) => c !== u.code && def(g, c).type === "Unit").sort((a, b) => cardValue(g, b) - cardValue(g, a));
      if (units[0]) trashToHand(g, p, units[0]);
    },
  },
  "cb-v-roamer-of-the-badlands": {
    onSteal: (_g, _p, s, stealer, die) => {
      if (s.kind === "unit" && stealer === s.u) die.value = Math.min(die.sides, die.value + 5);
    },
    endTurn: (g, p) => {
      if (gigs8(g.players[p]) >= 2) drawCards(g, p, 1);
    },
  },
  "dmarket:904929": {
    choices: (g, p) => {
      const r = cred(g.players[p]) >= 12 ? rivalUnits(g, p, (u) => rivalPower(g, p, u) <= 5) : [];
      return r.length ? r : [{}];
    },
    play: (g, p, c) => killRival(g, p, c.uid),
  },
  "cb-minotaur": {
    choices: (g, p) => {
      const r = cred(g.players[p]) > cred(g.players[opp(p)]) ? rivalUnits(g, p, (u) => rivalPower(g, p, u) <= 5) : [];
      return r.length ? r : [{}];
    },
    play: (g, p, c) => killRival(g, p, c.uid),
  },
  "cb-octant": { cost: (g, p) => Math.max(1, 7 - gigs8(g.players[p])) },
  "cb-yorinobu-arasaka-steel-dragon": {
    choices: (g, p) => {
      const ps = g.players[p];
      const out: Choice[] = [];
      const seen = new Set<string>();
      for (const [zone, mode] of [
        [ps.hand, 0],
        [ps.trash, 1],
      ] as const) {
        for (const code of zone) {
          const key = `${code}`;
          if (seen.has(key) || def(g, code).type !== "Unit" || (def(g, code).cost ?? 0) > 4) continue;
          seen.add(key);
          out.push({ code, mode });
        }
      }
      return [...out, {}];
    },
    play: (g, p, c) => {
      if (!c.code) return;
      const u = playFree(g, p, c.code, c.mode === 0 ? "hand" : "trash");
      if (u) u.canAttackUnitsNow = true;
    },
  },

  // ===== Jaune =====
  "cb-adrenaline-converter": {
    play: (g, p, c) => {
      const u = unitOf(g, p, c.uid);
      if (u && g.players[opp(p)].gigs.length - g.players[p].gigs.length >= 2) u.adrenaline = true;
    },
  },
  "cb-zetatech-faceplate": {
    onSpent: (g, p) => {
      adjustForDistinct(g, p);
      if (distinctValues(g, p) >= 3) drawCards(g, p, 1);
    },
  },
  "cb-gorilla-arms": {
    onSteal: (g, p, s, stealer) => {
      if (s.kind !== "gear" || s.host !== stealer || stealer.readiedAfterWin) return;
      const mine = new Set(g.players[p].gigs.map((d) => d.value));
      const them = g.players[opp(p)];
      const i = them.gigs.findIndex((d) => !mine.has(d.value));
      // Marqueur « déjà utilisé ce tour » : réutilise readiedAfterWin (remis à zéro en fin de tour).
      stealer.readiedAfterWin = true;
      if (i >= 0) {
        g.players[p].gigs.push(...them.gigs.splice(i, 1));
        say(g, `Gorilla Arms vole un Gig supplémentaire`);
      }
    },
  },
  "cb-the-relic-experimental-biochip": {
    defeated: (g, p, u) => {
      const ps = g.players[p];
      const units = ps.trash.filter((c) => c !== u.code && def(g, c).type === "Unit" && (def(g, c).cost ?? 0) <= 9).sort((a, b) => cardValue(g, b) - cardValue(g, a));
      if (units[0]) playFree(g, p, units[0], "trash");
      const i = ps.trash.lastIndexOf(u.code);
      if (i >= 0) {
        ps.trash.splice(i, 1);
        ps.deck.unshift(u.code);
      }
    },
  },
  "cb-dum-dum-maelstrom-triggerman": {
    call: (g, p) => drawCards(g, p, 1),
    ability: {
      cost: () => 1,
      quick: true,
      choices: (g, p) => {
        const d = defenderOf(g, p);
        if (d && d.gear.length > 0) return [{ uid: d.uid }];
        if (isMyTurn(g, p)) return friendlyUnits(g, p, (u) => u.gear.length > 0 && !u.spent && !u.lag).slice(0, 1);
        return [];
      },
      run: (g, p, _s, c) => {
        const u = unitOf(g, p, c.uid);
        if (u) u.tmpPower += u.gear.length;
      },
    },
  },
  "cb-muamar-reyes-el-capita-n": {
    call: (g, p) => {
      const d = defenderOf(g, p);
      if (d) d.fightProof = true;
      else drawCards(g, p, 1);
    },
    ability: { cost: () => 0, choices: () => [{}], run: (g, p) => increaseBestGig(g, p, 1) },
  },
  "cb-river-ward-detective-on-the-hunt": {
    ability: {
      cost: () => 0,
      quick: true,
      choices: (g, p) => {
        const out: Choice[] = [];
        const seen = new Set<string>();
        const host = g.players[p].field.slice().sort(byPowerDesc(g, p))[0];
        if (!host) return out;
        for (const code of g.players[p].hand) {
          if (seen.has(code) || def(g, code).type !== "Gear" || (def(g, code).cost ?? 0) > 2) continue;
          seen.add(code);
          out.push({ code, uid: host.uid });
        }
        return out;
      },
      run: (g, p, _s, c) => {
        if (!c.code) return;
        const hand = g.players[p].hand;
        const i = hand.indexOf(c.code);
        if (i < 0) return;
        hand.splice(i, 1);
        equip(g, p, c.code, { uid: c.uid });
      },
    },
  },
  "cb-viktor-vektor-sit-down-and-relax": {
    call: (g, p) => searchTop(g, p, 5, 2, (c) => def(g, c).type === "Gear" && (def(g, c).cost ?? 0) <= 2),
  },
  "cb-rogue-amendiares-preem-solo": {
    onSteal: (g, p, _s, stealer, die) => {
      if (stealer.legendSlot === null) return;
      if (die.value % 2 === 0) drawCards(g, p, 1);
      else rivalDiscard(g, p, 1);
    },
  },
  "cb-afterparty-at-lizzie-s": {
    play: (g, p) => {
      adjustForDistinct(g, p);
      if (distinctValues(g, p) >= 2) drawCards(g, p, 1);
    },
  },
  "cb-safety-override": {
    choices: (g, p) => (defenderOf(g, p) || isMyTurn(g, p) ? [{}] : []),
    play: (g, p) => {
      g.players[p].safetyOverride = true;
    },
  },
  "cb-the-heist": {
    play: (g, p) => {
      const got = millAndTake(g, p, 4, ofType(g, "Gear"));
      if (!got) return;
      const cost = def(g, got).cost ?? 0;
      const hosts = gearHosts(g, p);
      if (hosts.length && g.players[p].gigs.some((d) => d.value === cost)) {
        const hand = g.players[p].hand;
        hand.splice(hand.lastIndexOf(got), 1);
        equip(g, p, got, hosts[0]);
      }
    },
  },
  "cb-cyberpsychosis": {
    choices: (g, p) => {
      const d = defenderOf(g, p);
      if (d) return d.gear.length ? [{ uid: d.uid }] : [];
      return friendlyUnits(g, p, (u) => u.gear.length > 0 && !u.spent && (!u.lag || u.adrenaline)).slice(0, 2);
    },
    play: (g, p, c) => {
      const u = unitOf(g, p, c.uid);
      if (!u) return;
      u.tmpPower += 3 * u.gear.length;
      u.psycho = true;
    },
  },
  "cb-live-with-the-aftermath": {
    playable: (g, p) => g.players[opp(p)].field.length > 0,
    play: (g, p) => {
      for (const o of [p, opp(p)] as P[]) {
        const worst = g.players[o].field.slice().sort((a, b) => unitPower(g, o, a) - unitPower(g, o, b))[0];
        if (worst) defeatUnit(g, o, worst.uid, o === p ? null : p);
      }
    },
  },
  "cb-bootleg-black-sapphire-show": {
    play: (g, p) => {
      const ps = g.players[p];
      if (ps.deck.pop() !== undefined) {
        ps.eddies++;
        ps.eddiesReady++;
      }
      if (ps.gigs.some((d) => d.value % 2 === 0) && ps.gigs.some((d) => d.value % 2 === 1)) drawCards(g, p, 2);
    },
  },
  "cb-sketchy-ripper": { attack: (g, p) => searchTop(g, p, 3, 1, ofType(g, "Gear")) },
  "cb-augmented-negotiators": { onBlock: (g, p) => rivalDiscard(g, p, 1) },
  "cb-dexter-deshawn-one-last-chance": {
    play: (g, p) => increaseBestGig(g, p, 1),
    attack: (g, p) => increaseBestGig(g, p, 1),
    defeated: (g, p) => {
      if (Math.abs(cred(g.players[p]) - cred(g.players[opp(p)])) >= 10) drawCards(g, p, 2);
    },
  },
  "cb-maelstrom-goons": {
    onSteal: (g, p, s, stealer) => {
      if (s.kind === "unit" && stealer === s.u && s.u.gear.length > 0) rivalDiscard(g, p, 1);
    },
  },
  "cb-viktor-vektor-you-might-feel-a-little-pinch": {
    play: (g, p, _c, self) => {
      const ps = g.players[p];
      const gear = ps.trash.filter((c) => def(g, c).type === "Gear" && hasTag(g, c, "CYBERWARE") && (def(g, c).cost ?? 0) <= 2).sort((a, b) => cardValue(g, b) - cardValue(g, a))[0];
      const host = ps.field.filter((u) => u !== self).sort(byPowerDesc(g, p))[0];
      if (!gear || !host) return;
      ps.trash.splice(ps.trash.lastIndexOf(gear), 1);
      equip(g, p, gear, { uid: host.uid });
    },
  },
  "cb-gilded-mato-n": {
    choices: (g, p) => {
      const hasGear = g.players[p].field.some((u) => u.gear.length > 0);
      return hasGear ? [...rivalUnits(g, p, (u) => (def(g, u.code).cost ?? 0) <= 3), {}] : [{}];
    },
    play: (g, p, c) => {
      if (c.uid === undefined) return;
      const ps = g.players[p];
      const host = ps.field.find((u) => u.gear.length > 0);
      if (!host) return;
      const [gear] = host.gear.splice(0, 1);
      ps.trash.push(gear.code);
      killRival(g, p, c.uid);
    },
  },
  "cb-hanako-arasaka-in-a-gilded-cage": {
    play: (g, p) => {
      const values = new Set(g.players[p].gigs.map((d) => d.value));
      searchTop(g, p, 4, 4, (c) => values.has(def(g, c).cost ?? -1));
    },
  },
  "cb-offduty-malfini": {
    choices: (g, p) => rivalUnits(g, p, (u) => !u.spent),
    play: (g, p, c, self) => {
      if (self) self.spent = true;
      const u = unitOf(g, opp(p), c.uid);
      if (u) spendUnit(g, opp(p), u);
    },
  },
  "cb-t-bug-amateur-philosopher": { defeated: (g, p) => callLegend(g, p, true) },
  "cb-caliber-totentanz-s-top-dog": {
    choices: (g, p) => {
      const r = rivalUnits(g, p, (u) => (def(g, u.code).cost ?? 0) <= 2);
      return r.length ? r : [{}];
    },
    play: (g, p, c) => killRival(g, p, c.uid),
    defeated: (g, p) => rivalDiscard(g, p, 1),
  },
  "cb-heywood-ripperdoc": {
    choices: (g, p) => {
      const out: Choice[] = [];
      for (const u of g.players[opp(p)].field) for (const gear of u.gear) out.push({ uid: u.uid, code: gear.code });
      return [...out, {}];
    },
    play: (g, p, c) => {
      const u = unitOf(g, opp(p), c.uid);
      const i = u ? u.gear.findIndex((x) => x.code === c.code) : -1;
      if (!u || i < 0) return;
      const [gear] = u.gear.splice(i, 1);
      g.players[opp(p)].trash.push(gear.code);
      if (g.players[p].gigs.some((d) => d.value === (def(g, gear.code).cost ?? -1))) drawCards(g, p, 1);
    },
  },
  "cb-jackie-welles-ride-or-die-choom": {
    attack: (g, p, u) => {
      u.tmpPower += 2 * g.players[p].gigs.filter((d) => d.value % 2 === 0).length;
    },
    defeated: (g, p) => drawCards(g, p, g.players[p].gigs.filter((d) => d.value % 2 === 1).length),
  },
  "cb-trauma-team-operatives": {
    cost: (g, p) => Math.max(1, 7 - g.players[p].trash.filter((c) => def(g, c).type === "Unit").length),
  },
  "cb-adam-smasher-metal-over-meat": {
    play: (g, p, _c, self) => {
      for (const o of [p, opp(p)] as P[]) {
        for (const u of g.players[o].field.slice()) if (u !== self) defeatUnit(g, o, u.uid, o === p ? null : p);
      }
    },
  },
};

function placide(g: G, p: P, uid: number | undefined) {
  if (uid === undefined) return;
  const ps = g.players[p];
  const progs = ps.hand.filter(ofType(g, "Program")).sort((a, b) => cardValue(g, a) - cardValue(g, b));
  if (!progs[0] || !unitOf(g, opp(p), uid)) return;
  ps.trash.push(...ps.hand.splice(ps.hand.indexOf(progs[0]), 1));
  bottomDeckUnit(g, opp(p), uid);
}

/** Cartes dont l'effet n'est pas codé (ou partiellement) : à éviter dans les decks générés. */
export const UNSUPPORTED = new Set([
  "cb-panam-palmer-nomad-cavalry",
  "cb-rebecca-having-a-moment",
  "dmarket:924040",
  "cb-evelyn-parker-beautiful-enigma",
  "cb-kiroshi-optics",
]);
