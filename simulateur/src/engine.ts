// Moteur de règles du Cyberpunk TCG (guide officiel + FAQ officielle) : mise en place, tours, paiement,
// combats, vols de Gigs, réactions, conditions de victoire (7 Gigs au début de son tour, prolongation
// après le 7e tour de chaque joueur, deck vide). Les effets propres aux cartes sont dans cards.ts.
import { SCRIPTS, type Script, type Source } from "./cards";
import type {
  Action,
  Agent,
  CardDef,
  Choice,
  GameState,
  GearInst,
  LegendSlot,
  PlayerId,
  PlayerState,
  Reaction,
  SourceRef,
  UnitInst,
} from "./types";

export const MAX_TURNS = 40;
const DICE = [4, 6, 8, 10, 12, 20];

// ---------- Utilitaires ----------

export function opp(p: PlayerId): PlayerId {
  return p === 0 ? 1 : 0;
}

export function def(g: GameState, code: string): CardDef {
  const d = g.defs.get(code);
  if (!d) throw new Error(`Carte inconnue : ${code}`);
  return d;
}

export function script(code: string): Script {
  return SCRIPTS[code] ?? {};
}

export function shuffle<T>(arr: T[], rng: () => number) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function say(g: GameState, msg: string) {
  if (g.log && g.depth === 0) g.log.push(`[T${g.turn}] ${msg}`);
}

export function event(g: GameState, t: string, p: PlayerId, code: string, extra: { n?: number; other?: string } = {}) {
  if (g.events && g.depth === 0) g.events.push({ t, p, code, turn: g.turn, ...extra });
}

export function nm(g: GameState, code: string) {
  return def(g, code).name;
}

export function cred(ps: PlayerState) {
  let s = 0;
  for (const d of ps.gigs) s += d.value;
  return s;
}

export function hasTag(g: GameState, code: string, tag: string) {
  return def(g, code).tags.includes(tag);
}

export function valuePairs(ps: PlayerState) {
  const counts = new Map<number, number>();
  for (const d of ps.gigs) counts.set(d.value, (counts.get(d.value) ?? 0) + 1);
  let pairs = 0;
  for (const n of counts.values()) pairs += Math.floor(n / 2);
  return pairs;
}

export function minGigs(ps: PlayerState) {
  return ps.gigs.filter((d) => d.value === 1).length;
}

export function gigs8(ps: PlayerState) {
  return ps.gigs.filter((d) => d.value >= 8).length;
}

export function faceUpLegends(ps: PlayerState) {
  return ps.legends.filter((l) => l.faceUp && l.zone !== "removed").length;
}

export function findUnit(g: GameState, uid: number): { p: PlayerId; u: UnitInst } | null {
  for (const p of [0, 1] as PlayerId[]) {
    const u = g.players[p].field.find((x) => x.uid === uid);
    if (u) return { p, u };
  }
  return null;
}

export function newUnit(g: GameState, code: string): UnitInst {
  return {
    uid: g.nextUid++,
    code,
    spent: false,
    lag: true,
    fresh: true,
    gear: [],
    tmpPower: 0,
    fightBonus: 0,
    adrenaline: def(g, code).adrenaline,
    canAttackUnitsNow: false,
    attackReady: false,
    tmpBlocker: false,
    noAttack: false,
    noReady: false,
    mustAttack: false,
    legendSlot: null,
    stoleThisTurn: false,
    fightProof: false,
    psycho: false,
    psychoTriggered: false,
    readiedAfterWin: false,
    firstSpendDone: false,
    stealMinus: 0,
  };
}

// ---------- Clonage (anticipation) ----------

function cloneUnit(u: UnitInst): UnitInst {
  return { ...u, gear: u.gear.slice() };
}

function clonePlayer(ps: PlayerState): PlayerState {
  return {
    ...ps,
    deck: ps.deck.slice(),
    hand: ps.hand.slice(),
    trash: ps.trash.slice(),
    legends: ps.legends.map((l) => ({ ...l, gear: l.gear.slice() })),
    field: ps.field.map(cloneUnit),
    gigs: ps.gigs.map((d) => ({ ...d })),
    fixer: ps.fixer.slice(),
  };
}

export function cloneGame(g: GameState, rng: () => number = g.rng): GameState {
  return {
    ...g,
    players: [clonePlayer(g.players[0]), clonePlayer(g.players[1])],
    rng,
    log: null,
    events: null,
    attack: g.attack ? { ...g.attack } : null,
  };
}

// ---------- Mise en place ----------

export type DeckList = { name: string; legends: string[]; cards: string[] };

function newPlayer(deck: DeckList, rng: () => number): PlayerState {
  const cards = deck.cards.slice();
  shuffle(cards, rng);
  const legends = deck.legends.slice();
  shuffle(legends, rng);
  return {
    deck: cards,
    hand: [],
    trash: [],
    eddies: 0,
    eddiesReady: 0,
    legends: legends.map((code) => ({ code, faceUp: false, spent: false, zone: "area", gear: [] })),
    field: [],
    gigs: [],
    fixer: DICE.slice(),
    sold: false,
    calledTurn: -1,
    mulliganed: false,
    turnsTaken: 0,
    playedProgramThisTurn: false,
    blueBonusDone: false,
    firstArasakaAttackDone: false,
    arasakaDefeatDrawDone: false,
    rogueStealBonusDone: false,
    nextProgramDiscount: false,
    appetite: false,
    safetyOverride: false,
    rebootOptics: false,
    cyberwareDiscountUsed: false,
    goSoloDiscount: 0,
    chromeFang: false,
    westbrook: false,
  };
}

export function createGame(
  defs: Map<string, CardDef>,
  decks: [DeckList, DeckList],
  agents: [Agent, Agent],
  rng: () => number,
  opts: { first?: PlayerId; log?: boolean; events?: boolean } = {},
): GameState {
  const g: GameState = {
    defs,
    players: [newPlayer(decks[0], rng), newPlayer(decks[1], rng)],
    active: 0,
    first: opts.first ?? (rng() < 0.5 ? 0 : 1),
    turn: 0,
    winner: null,
    draw: false,
    nextUid: 1,
    rng,
    depth: 0,
    log: opts.log ? [] : null,
    events: opts.events ? [] : null,
    agents,
    attack: null,
    opening: [[], []],
    initial: [[], []],
  };
  g.active = g.first;
  // Le premier joueur engage ses 2 Legends de gauche et ne les redresse pas à son premier tour.
  const fp = g.players[g.first];
  fp.legends[0].spent = true;
  fp.legends[1].spent = true;
  for (const p of [0, 1] as PlayerId[]) {
    const ps = g.players[p];
    for (let i = 0; i < 6; i++) ps.hand.push(ps.deck.pop() as string);
  }
  return g;
}

/** Mulligans (chaque joueur peut une fois remélanger sa main et repiocher 6), puis premier tour. */
export function startGame(g: GameState) {
  g.initial = [g.players[0].hand.slice(), g.players[1].hand.slice()];
  for (const p of [g.first, opp(g.first)]) {
    const ps = g.players[p];
    say(g, `J${p} main de départ : ${ps.hand.map((c) => nm(g, c)).join(", ")}`);
    if (g.agents[p].mulligan(g, p)) {
      ps.deck.push(...ps.hand);
      ps.hand = [];
      shuffle(ps.deck, g.rng);
      for (let i = 0; i < 6; i++) ps.hand.push(ps.deck.pop() as string);
      ps.mulliganed = true;
      say(g, `J${p} mulligan → ${ps.hand.map((c) => nm(g, c)).join(", ")}`);
    }
  }
  g.opening = [g.players[0].hand.slice(), g.players[1].hand.slice()];
  startTurn(g);
}

// ---------- Pioche, défausse, meule ----------

export function drawCards(g: GameState, p: PlayerId, n: number) {
  const ps = g.players[p];
  for (let i = 0; i < n; i++) {
    const c = ps.deck.pop();
    if (c === undefined) {
      if (g.winner === null) {
        g.winner = opp(p);
        say(g, `J${p} doit piocher dans un deck vide : J${opp(p)} gagne`);
      }
      return;
    }
    ps.hand.push(c);
    event(g, "draw", p, c);
  }
}

/** Valeur heuristique d'une carte en main (pour choisir quoi défausser). */
export function cardValue(g: GameState, code: string) {
  const d = def(g, code);
  const base = d.cost ?? 0;
  if (d.type === "Unit") return base + d.power / 4;
  if (d.type === "Gear") return base + d.power / 2;
  return base + 0.5;
}

export function discardWorst(g: GameState, p: PlayerId, n: number) {
  const ps = g.players[p];
  for (let i = 0; i < n && ps.hand.length > 0; i++) {
    let worst = 0;
    for (let j = 1; j < ps.hand.length; j++) if (cardValue(g, ps.hand[j]) < cardValue(g, ps.hand[worst])) worst = j;
    const [c] = ps.hand.splice(worst, 1);
    ps.trash.push(c);
    say(g, `J${p} défausse ${nm(g, c)}`);
  }
}

export function millTop(g: GameState, p: PlayerId, n: number): string[] {
  const ps = g.players[p];
  const out: string[] = [];
  for (let i = 0; i < n && ps.deck.length > 0; i++) {
    const c = ps.deck.pop() as string;
    ps.trash.push(c);
    out.push(c);
  }
  return out;
}

/** Retire une carte précise de la défausse et l'ajoute à la main. */
export function trashToHand(g: GameState, p: PlayerId, code: string) {
  const ps = g.players[p];
  const i = ps.trash.lastIndexOf(code);
  if (i >= 0) {
    ps.trash.splice(i, 1);
    ps.hand.push(code);
  }
}

export function readyEddies(g: GameState, p: PlayerId, n: number) {
  const ps = g.players[p];
  ps.eddiesReady = Math.min(ps.eddies, ps.eddiesReady + n);
}

// ---------- Sources d'effets ----------

export function sources(g: GameState, p: PlayerId): Source[] {
  const ps = g.players[p];
  const out: Source[] = [];
  for (const u of ps.field) {
    out.push({ kind: "unit", u });
    for (const gear of u.gear) out.push({ kind: "gear", gear, host: u, slot: null });
  }
  ps.legends.forEach((l, slot) => {
    if (l.zone !== "area") return;
    if (l.faceUp) out.push({ kind: "legend", slot });
    for (const gear of l.gear) out.push({ kind: "gear", gear, host: null, slot });
  });
  return out;
}

export function sourceCode(g: GameState, p: PlayerId, s: Source) {
  if (s.kind === "unit") return s.u.code;
  if (s.kind === "gear") return s.gear.code;
  return g.players[p].legends[s.slot].code;
}

export function resolveRef(g: GameState, p: PlayerId, ref: SourceRef): Source | null {
  const ps = g.players[p];
  if (ref.kind === "legend") return ps.legends[ref.slot]?.zone === "area" ? { kind: "legend", slot: ref.slot } : null;
  if (ref.kind === "unit") {
    const u = ps.field.find((x) => x.uid === ref.uid);
    return u ? { kind: "unit", u } : null;
  }
  for (const u of ps.field) {
    const gear = u.gear.find((x) => x.uid === ref.uid);
    if (gear) return { kind: "gear", gear, host: u, slot: null };
  }
  for (let slot = 0; slot < ps.legends.length; slot++) {
    const gear = ps.legends[slot].gear.find((x) => x.uid === ref.uid);
    if (gear) return { kind: "gear", gear, host: null, slot };
  }
  return null;
}

export function refOf(s: Source): SourceRef {
  if (s.kind === "unit") return { kind: "unit", uid: s.u.uid };
  if (s.kind === "gear") return { kind: "gear", uid: s.gear.uid };
  return { kind: "legend", slot: s.slot };
}

/** Effet déclenché sur toutes les sources d'un joueur (copie de la liste : les effets peuvent la modifier). */
function trigger(g: GameState, p: PlayerId, hook: "endTurn" | "startTurn") {
  for (const s of sources(g, p)) {
    const fn = script(sourceCode(g, p, s))[hook];
    if (fn) fn(g, p, s);
    if (g.winner !== null) return;
  }
}

// ---------- Puissance ----------

export type PowerCtx = { attacking?: boolean; vs?: UnitInst | null };

export function unitPower(g: GameState, p: PlayerId, u: UnitInst, ctx: PowerCtx = {}): number {
  const d = def(g, u.code);
  let pw = d.power + u.tmpPower;
  for (const gear of u.gear) pw += def(g, gear.code).power;
  const self = script(u.code).selfPower;
  if (self) pw += self(g, p, u, ctx);
  for (const s of sources(g, p)) {
    const aura = script(sourceCode(g, p, s)).aura;
    if (aura) pw += aura(g, p, s, u, ctx);
  }
  if (ctx.vs) pw += u.fightBonus;
  return Math.max(0, pw);
}

// ---------- Paiement ----------

export function available(g: GameState, p: PlayerId) {
  const ps = g.players[p];
  let n = ps.eddiesReady;
  for (const l of ps.legends) if (l.zone === "area" && !l.spent) n++;
  return n;
}

/** Ordre de paiement : Eddies, Legends face cachée, Legends à Gear « quand dépensée », puis les autres. */
function legendPayRank(l: LegendSlot) {
  if (!l.faceUp) return 0;
  if (l.gear.some((x) => script(x.code).onSpent)) return 1;
  if (!script(l.code).ability) return 2;
  return 3;
}

export function pay(g: GameState, p: PlayerId, n: number, keepSlot: number | null = null): boolean {
  if (n <= 0) return true;
  if (available(g, p) < n) return false;
  const ps = g.players[p];
  const fromEddies = Math.min(n, ps.eddiesReady);
  ps.eddiesReady -= fromEddies;
  let rest = n - fromEddies;
  if (rest === 0) return true;
  const slots = ps.legends
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => l.zone === "area" && !l.spent)
    .sort((a, b) => legendPayRank(a.l) - legendPayRank(b.l) + (a.i === keepSlot ? 10 : 0) - (b.i === keepSlot ? 10 : 0));
  for (const { i } of slots) {
    if (rest === 0) break;
    spendLegend(g, p, i);
    rest--;
  }
  return true;
}

export function spendLegend(g: GameState, p: PlayerId, slot: number) {
  const l = g.players[p].legends[slot];
  l.spent = true;
  for (const gear of l.gear.slice()) script(gear.code).onSpent?.(g, p, { kind: "gear", gear, host: null, slot });
  onAnySpent(g, p, l.gear.length > 0);
}

export function spendUnit(g: GameState, p: PlayerId, u: UnitInst) {
  u.spent = true;
  const sc = script(u.code).onSpent;
  if (sc) sc(g, p, { kind: "unit", u });
  for (const gear of u.gear.slice()) script(gear.code).onSpent?.(g, p, { kind: "gear", gear, host: u, slot: null });
  onAnySpent(g, p, u.gear.length > 0);
}

/** Alt Cunningham (Mother of Daemons) : une Unit ou Legend équipée alliée dépensée → pioche 1. */
function onAnySpent(g: GameState, p: PlayerId, equipped: boolean) {
  if (!equipped) return;
  for (const u of g.players[p].field) if (u.code === "cb-alt-cunningham-mother-of-daemons") drawCards(g, p, 1);
}

// ---------- Coûts ----------

export function playCost(g: GameState, p: PlayerId, code: string): number {
  const d = def(g, code);
  const sc = script(code);
  let c = sc.cost ? sc.cost(g, p) : (d.cost ?? 0);
  const ps = g.players[p];
  if (d.type === "Program" && ps.nextProgramDiscount) c = Math.max(1, c - minGigs(ps));
  if (d.type === "Gear" && d.tags.includes("CYBERWARE") && !ps.cyberwareDiscountUsed) {
    if (ps.field.some((u) => u.code === "cb-viktor-vektor-drop-your-illusions")) c = Math.max(1, c - 3);
  }
  return c;
}

export function goSoloCost(g: GameState, p: PlayerId, slot: number) {
  const ps = g.players[p];
  const d = def(g, ps.legends[slot].code);
  let c = d.cost ?? 99;
  for (const u of g.players[opp(p)].field) c += 2 * u.gear.filter((x) => x.code === "cb-riot-shield").length;
  if (ps.goSoloDiscount > 0) c = Math.max(1, c - ps.goSoloDiscount);
  return c;
}

// ---------- Gigs ----------

export function setDie(g: GameState, owner: PlayerId, idx: number, value: number, by: PlayerId) {
  const d = g.players[owner].gigs[idx];
  const v = Math.max(1, Math.min(d.sides, value));
  if (v === d.value) return;
  d.value = v;
  if (by !== owner) meredithTrigger(g, owner);
}

/** Meredith Stout : quand l'adversaire ajuste ou échange des Gigs alliés, reprendre une carte de la défausse. */
export function meredithTrigger(g: GameState, owner: PlayerId) {
  const ps = g.players[owner];
  if (!ps.field.some((u) => u.code === "cb-meredith-stout-stone-cold-corpo") || ps.trash.length === 0) return;
  let best = ps.trash[0];
  for (const c of ps.trash) if (cardValue(g, c) > cardValue(g, best)) best = c;
  trashToHand(g, owner, best);
  say(g, `J${owner} (Meredith) reprend ${nm(g, best)}`);
}

export function swapGigs(g: GameState, p: PlayerId, by: PlayerId) {
  // p échange son plus petit Gig contre le plus gros Gig adverse.
  const me = g.players[p];
  const them = g.players[opp(p)];
  if (me.gigs.length === 0 || them.gigs.length === 0) return;
  let lo = 0;
  me.gigs.forEach((d, i) => {
    if (d.value < me.gigs[lo].value) lo = i;
  });
  let hi = 0;
  them.gigs.forEach((d, i) => {
    if (d.value > them.gigs[hi].value) hi = i;
  });
  if (them.gigs[hi].value <= me.gigs[lo].value) return;
  const mine = me.gigs[lo];
  me.gigs[lo] = them.gigs[hi];
  them.gigs[hi] = mine;
  say(g, `J${p} échange un Gig ${mine.value} contre un Gig ${me.gigs[lo].value}`);
  meredithTrigger(g, by === p ? opp(p) : p);
}

/** Augmente le meilleur Gig allié de jusqu'à n (vise 8+ d'abord, sinon le plus gros gain). */
export function increaseBestGig(g: GameState, p: PlayerId, n: number) {
  const ps = g.players[p];
  if (ps.gigs.length === 0) return;
  let best = -1;
  let bestScore = -1;
  ps.gigs.forEach((d, i) => {
    const nv = Math.min(d.sides, d.value + n);
    const gain = nv - d.value;
    const reach8 = d.value < 8 && nv >= 8 ? 10 : 0;
    const score = reach8 + gain;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  if (best >= 0) setDie(g, p, best, ps.gigs[best].value + n, p);
}

/** Diminue jusqu'à n : vers un Gig min allié si utile, sinon le plus gros Gig adverse. */
export function decreaseGig(g: GameState, p: PlayerId, n: number, preferOwnMin: boolean) {
  const me = g.players[p];
  if (preferOwnMin) {
    const candidates = me.gigs.map((d, i) => ({ d, i })).filter(({ d }) => d.value > 1 && d.value - n <= 1);
    if (candidates.length > 0) {
      candidates.sort((a, b) => a.d.value - b.d.value);
      setDie(g, p, candidates[0].i, 1, p);
      return;
    }
  }
  const them = g.players[opp(p)];
  if (them.gigs.length === 0) return;
  let hi = 0;
  them.gigs.forEach((d, i) => {
    if (d.value > them.gigs[hi].value) hi = i;
  });
  setDie(g, opp(p), hi, them.gigs[hi].value - n, p);
}

function rollDie(g: GameState, sides: number) {
  return 1 + Math.floor(g.rng() * sides);
}

// ---------- Défaite d'une Unit ----------

export function defeatUnit(g: GameState, owner: PlayerId, uid: number, killer: PlayerId | null = null): boolean {
  const ps = g.players[owner];
  const idx = ps.field.findIndex((x) => x.uid === uid);
  if (idx < 0) return false;
  const u = ps.field[idx];
  // Remplacements : Deadman Transmitter, puis Jackie Welles (Mama's Favorite) depuis la zone des Legends.
  const dm = u.gear.findIndex((x) => x.code === "cb-deadman-transmitter");
  if (dm >= 0) {
    const [gear] = u.gear.splice(dm, 1);
    ps.trash.push(gear.code);
    say(g, `J${owner} : Deadman Transmitter détruit à la place de ${nm(g, u.code)}`);
    return false;
  }
  const jackie = ps.legends.findIndex((l) => l.zone === "area" && l.faceUp && l.code === "cb-jackie-welles-mama-s-favorite");
  if (jackie >= 0 && (def(g, u.code).cost ?? 0) >= 5 && available(g, owner) >= 1) {
    pay(g, owner, 1, jackie);
    ps.legends[jackie].zone = "removed";
    for (const gear of ps.legends[jackie].gear) ps.trash.push(gear.code);
    ps.legends[jackie].gear = [];
    say(g, `J${owner} : Jackie Welles se sacrifie pour ${nm(g, u.code)}`);
    return false;
  }
  ps.field.splice(idx, 1);
  for (const gear of u.gear) ps.trash.push(gear.code);
  if (u.legendSlot !== null) {
    ps.legends[u.legendSlot].zone = "removed";
  } else {
    ps.trash.push(u.code);
  }
  say(g, `${nm(g, u.code)} (J${owner}) est détruit`);
  if (killer !== null) event(g, "kill", killer, "", { other: u.code });
  event(g, "lost", owner, u.code);
  // Effets {Defeated} et déclencheurs liés.
  script(u.code).defeated?.(g, owner, u);
  for (const gear of u.gear) script(gear.code).defeated?.(g, owner, u);
  if (hasTag(g, u.code, "ARASAKA") && !ps.arasakaDefeatDrawDone && ps.field.some((x) => x.code === "cb-yorinobu-arasaka-steel-dragon")) {
    ps.arasakaDefeatDrawDone = true;
    drawCards(g, owner, 1);
  }
  if (u.gear.length > 0 && ps.legends.some((l) => l.zone === "area" && l.faceUp && l.code === "cb-river-ward-detective-on-the-hunt")) {
    millTop(g, owner, 1);
  }
  return true;
}

// ---------- Legends ----------

export function canCall(g: GameState, p: PlayerId) {
  const ps = g.players[p];
  return ps.calledTurn !== g.turn && ps.legends.some((l) => l.zone === "area" && !l.faceUp);
}

export function callLegend(g: GameState, p: PlayerId, free: boolean, slot: number | null = null) {
  const ps = g.players[p];
  if (!canCall(g, p)) return;
  if (!free && !pay(g, p, 1)) return;
  const down = ps.legends.map((l, i) => ({ l, i })).filter(({ l }) => l.zone === "area" && !l.faceUp);
  if (down.length === 0) return;
  const pick = slot !== null && down.some((x) => x.i === slot) ? slot : down[Math.floor(g.rng() * down.length)].i;
  ps.calledTurn = g.turn;
  ps.legends[pick].faceUp = true;
  const code = ps.legends[pick].code;
  say(g, `J${p} appelle ${nm(g, code)}`);
  event(g, "call", p, code);
  script(code).call?.(g, p, pick);
}

// ---------- Entrée en jeu ----------

export function putUnit(g: GameState, p: PlayerId, code: string, c: Choice): UnitInst {
  const u = newUnit(g, code);
  g.players[p].field.push(u);
  script(code).play?.(g, p, c, u);
  return u;
}

/** Hôtes possibles d'un Gear : Units alliées et Legends face visible dans la zone des Legends. */
export function gearHosts(g: GameState, p: PlayerId, filter?: (u: UnitInst) => boolean): Choice[] {
  const ps = g.players[p];
  const out: Choice[] = ps.field.filter((u) => !filter || filter(u)).map((u) => ({ uid: u.uid }));
  if (!filter) ps.legends.forEach((l, slot) => l.zone === "area" && l.faceUp && out.push({ slot }));
  return out;
}

export function equip(g: GameState, p: PlayerId, code: string, c: Choice) {
  const gear: GearInst = { uid: g.nextUid++, code };
  const ps = g.players[p];
  if (c.uid !== undefined) {
    const u = ps.field.find((x) => x.uid === c.uid);
    if (!u) {
      ps.trash.push(code);
      return;
    }
    u.gear.push(gear);
  } else if (c.slot !== undefined) {
    ps.legends[c.slot].gear.push(gear);
  }
  script(code).play?.(g, p, c, null);
}

function playFromHand(g: GameState, p: PlayerId, code: string, c: Choice, free: boolean) {
  const ps = g.players[p];
  const i = ps.hand.indexOf(code);
  if (i < 0) return;
  const d = def(g, code);
  if (!free && !pay(g, p, playCost(g, p, code))) return;
  ps.hand.splice(i, 1);
  resolvePlayed(g, p, code, c, d);
}

/** Résout une carte jouée (depuis la main, la défausse, le deck…). */
export function resolvePlayed(g: GameState, p: PlayerId, code: string, c: Choice, d = def(g, code)) {
  const ps = g.players[p];
  say(g, `J${p} joue ${d.name}${describeChoice(g, c)}`);
  event(g, "play", p, code);
  if (d.color === "Blue" && (d.type === "Unit" || d.type === "Gear")) blueBonus(g, p);
  if (d.type === "Unit") {
    const u = putUnit(g, p, code, c);
    if (g.players[opp(p)].field.some((x) => x.code === "cb-maxtac-suppression-team")) u.adrenaline = false;
  } else if (d.type === "Gear") {
    if (d.tags.includes("CYBERWARE")) ps.cyberwareDiscountUsed = true;
    equip(g, p, code, c);
  } else {
    ps.playedProgramThisTurn = true;
    ps.nextProgramDiscount = false;
    script(code).play?.(g, p, c, null);
    if (d.tags.includes("BRAINDANCE")) judyBonus(g, p);
    ps.trash.push(code);
  }
}

function blueBonus(g: GameState, p: PlayerId) {
  const ps = g.players[p];
  if (ps.blueBonusDone) return;
  if (!ps.legends.some((l) => l.zone === "area" && l.faceUp && l.code === "cb-jackie-welles-pour-one-out-for-me")) return;
  ps.blueBonusDone = true;
  const before = minGigs(ps);
  decreaseGig(g, p, 2, true);
  if (minGigs(ps) > before) drawCards(g, p, 1);
}

function judyBonus(g: GameState, p: PlayerId) {
  const ps = g.players[p];
  if (!ps.legends.some((l) => l.zone === "area" && l.faceUp && l.code === "cb-judy-a-lvarez-braindance-maestro")) return;
  const u = ps.field[0];
  if (u) u.tmpPower += 1;
}

export function describeChoice(g: GameState, c: Choice) {
  const parts: string[] = [];
  if (c.uid !== undefined) {
    const f = findUnit(g, c.uid);
    if (f) parts.push(`→ ${nm(g, f.u.code)} (J${f.p})`);
  }
  if (c.slot !== undefined && c.uid === undefined) parts.push(`→ Legend ${c.slot}`);
  if (c.mode !== undefined) parts.push(`mode ${c.mode}`);
  return parts.length ? ` ${parts.join(" ")}` : "";
}

// ---------- Début et fin de tour ----------

export function overtime(g: GameState) {
  return g.turn > 14;
}

/** Prolongation : dès qu'un joueur a la majorité des dés (7 sur 12), il gagne. */
export function checkOvertime(g: GameState) {
  if (g.winner !== null || !overtime(g)) return;
  for (const p of [0, 1] as PlayerId[]) {
    if (g.players[p].gigs.length >= 7) {
      g.winner = p;
      say(g, `Prolongation : J${p} a la majorité des Gigs et gagne`);
      return;
    }
  }
}

export function startTurn(g: GameState) {
  const p = g.active;
  const ps = g.players[p];
  g.turn++;
  ps.turnsTaken++;
  if (g.turn > MAX_TURNS) {
    g.draw = true;
    g.winner = null;
    return;
  }
  if (ps.gigs.length >= 7) {
    g.winner = p;
    say(g, `J${p} commence son tour avec ${ps.gigs.length} Gigs : victoire`);
    return;
  }
  // Effets « jusqu'à votre prochain tour ».
  ps.chromeFang = false;
  ps.westbrook = false;
  for (const u of g.players[opp(p)].field) u.noAttack = false;
  // Redressement.
  ps.eddiesReady = ps.eddies;
  const firstTurn = p === g.first && ps.turnsTaken === 1;
  ps.legends.forEach((l, i) => {
    if (!(firstTurn && i < 2)) l.spent = false;
  });
  for (const u of ps.field) {
    if (u.noReady) u.noReady = false;
    else u.spent = false;
  }
  say(g, `--- Tour de J${p} (gigs ${ps.gigs.length}-${g.players[opp(p)].gigs.length}, main ${ps.hand.length + 1}) ---`);
  drawCards(g, p, 1);
  if (g.winner !== null) return;
  // Gain d'un Gig : n'importe quel dé sauf le d20, toujours en dernier.
  if (ps.fixer.length > 0) {
    const options = ps.fixer.length === 1 ? ps.fixer.slice() : ps.fixer.filter((s) => s !== 20);
    const choice = options.length === 1 ? 0 : g.agents[p].chooseGig(g, p, options);
    const sides = options[choice];
    ps.fixer.splice(ps.fixer.indexOf(sides), 1);
    let value = rollDie(g, sides);
    const kerry = ps.legends.some((l) => l.zone === "area" && l.faceUp && l.code === "cb-kerry-eurodyne-axe-attitude-audience");
    if (kerry && value <= sides / 2 && value !== 1) value = rollDie(g, sides);
    ps.gigs.push({ sides, value });
    say(g, `J${p} gagne un Gig d${sides} = ${value}`);
    if (kerry && (value === 1 || value === sides)) drawCards(g, p, sides === 20 ? 3 : 1);
  }
  trigger(g, p, "startTurn");
  checkOvertime(g);
}

export function endTurn(g: GameState) {
  finishTurn(g);
  if (g.winner !== null) return;
  g.active = opp(g.active);
  startTurn(g);
}

/** Fin de tour (effets « à la fin du tour » et nettoyage), sans passer la main. */
export function finishTurn(g: GameState) {
  const p = g.active;
  const ps = g.players[p];
  trigger(g, p, "endTurn");
  if (g.winner !== null) return;
  // Cyberpsychosis : les Units qui ont volé ou combattu sont détruites.
  for (const u of ps.field.slice()) if (u.psycho && u.psychoTriggered) defeatUnit(g, p, u.uid);
  for (const pl of g.players) {
    for (const u of pl.field) {
      u.tmpPower = 0;
      u.fightBonus = 0;
      u.adrenaline = false;
      u.canAttackUnitsNow = false;
      u.attackReady = false;
      u.tmpBlocker = false;
      u.lag = false;
      u.fresh = false;
      u.stoleThisTurn = false;
      u.fightProof = false;
      u.psycho = false;
      u.psychoTriggered = false;
      u.readiedAfterWin = false;
      u.firstSpendDone = false;
      u.stealMinus = 0;
    }
  }
  for (const u of ps.field) u.mustAttack = false;
  ps.sold = false;
  ps.playedProgramThisTurn = false;
  ps.blueBonusDone = false;
  ps.firstArasakaAttackDone = false;
  ps.arasakaDefeatDrawDone = false;
  ps.rogueStealBonusDone = false;
  ps.nextProgramDiscount = false;
  ps.appetite = false;
  ps.safetyOverride = false;
  ps.cyberwareDiscountUsed = false;
  ps.goSoloDiscount = 0;
  g.players[opp(p)].rebootOptics = false;
  g.players[opp(p)].safetyOverride = false;
  checkOvertime(g);
}

// ---------- Attaques ----------

export function isBlocker(g: GameState, u: UnitInst) {
  return def(g, u.code).blocker || u.tmpBlocker || u.gear.some((x) => x.code === "cb-riot-shield" || x.code === "cb-mandibular-upgrade");
}

export function canAttack(g: GameState, p: PlayerId, u: UnitInst): boolean {
  if (u.spent || u.noAttack) return false;
  if (u.lag && !u.adrenaline && u.legendSlot === null && !u.canAttackUnitsNow) return false;
  if (u.fresh && g.players[opp(p)].field.some((x) => x.code === "cb-maxtac-suppression-team")) return false;
  const sc = script(u.code).canAttack;
  return sc ? sc(g, p, u) : true;
}

export function attackTargets(g: GameState, p: PlayerId, u: UnitInst): (number | null)[] {
  const targets: (number | null)[] = [];
  const sc = script(u.code);
  const unitsOnly = sc.unitsOnly?.(g, p, u) ?? false;
  const freshOnlyUnits = u.lag && !u.adrenaline && u.legendSlot === null;
  if (!unitsOnly && !freshOnlyUnits && g.players[opp(p)].gigs.length > 0) targets.push(null);
  for (const r of g.players[opp(p)].field) {
    if (r.spent || u.attackReady || (sc.attackReadyBlockers?.(g, p, u) && isBlocker(g, r))) targets.push(r.uid);
  }
  return targets;
}

function stealCount(g: GameState, p: PlayerId, u: UnitInst) {
  const pw = unitPower(g, p, u, { attacking: true });
  if (pw <= 0) return 0;
  return Math.max(0, Math.floor(pw / 10) + 1 - u.stealMinus - (g.attack?.stealMinus ?? 0));
}

/** Choix du dé volé : le d6 si 6th Street Recruits, sinon le plus gros (Street Cred et seuils 8+). */
function pickStealDie(g: GameState, p: PlayerId, u: UnitInst, allowed: number[]): number {
  const them = g.players[opp(p)];
  const sixth = g.players[p].field.some((x) => x.code === "cb-6th-street-recruits");
  let best = allowed[0];
  let bestScore = -Infinity;
  for (const i of allowed) {
    const d = them.gigs[i];
    let score = d.value + d.sides / 10;
    if (sixth && d.sides === 6) score += 20;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  void u;
  return best;
}

export function stealGigs(g: GameState, p: PlayerId, u: UnitInst, n: number) {
  const me = g.players[p];
  const them = g.players[opp(p)];
  const pw = unitPower(g, p, u, { attacking: true });
  let stolen = 0;
  for (let k = 0; k < n; k++) {
    const allowed: number[] = [];
    them.gigs.forEach((d, i) => {
      if (them.chromeFang && d.value > pw) return;
      if (them.westbrook && u.legendSlot !== null && d.value < pw) return;
      allowed.push(i);
    });
    if (allowed.length === 0) break;
    const i = pickStealDie(g, p, u, allowed);
    const die = them.gigs[i];
    // Alt Cunningham (Mother of Daemons) : défausser une carte de coût égal à la valeur annule le vol.
    if (them.field.some((x) => x.code === "cb-alt-cunningham-mother-of-daemons")) {
      const hi = them.hand.findIndex((c) => def(g, c).cost === die.value);
      if (hi >= 0) {
        them.trash.push(...them.hand.splice(hi, 1));
        continue;
      }
    }
    them.gigs.splice(i, 1);
    me.gigs.push(die);
    stolen++;
    u.stoleThisTurn = true;
    if (u.psycho) u.psychoTriggered = true;
    say(g, `${nm(g, u.code)} vole un Gig d${die.sides}=${die.value} (J${p} ${me.gigs.length} - J${opp(p)} ${them.gigs.length})`);
    for (const s of sources(g, p)) script(sourceCode(g, p, s)).onSteal?.(g, p, s, u, die);
    checkOvertime(g);
    if (g.winner !== null) return;
  }
  if (stolen > 0) event(g, "steal", p, u.code, { n: stolen });
}

export type FightResult = { attackerDied: boolean; defenderDied: boolean };

export function fight(g: GameState, ap: PlayerId, a: UnitInst, dp: PlayerId, d: UnitInst): FightResult {
  const pa = unitPower(g, ap, a, { attacking: true, vs: d });
  const pd = unitPower(g, dp, d, { vs: a });
  let aWins = pa > pd;
  let dWins = pd > pa;
  const tie = pa === pd;
  const johnny = "cb-johnny-silverhand-never-stop-fighting";
  if (a.code === johnny && hasTag(g, d.code, "CORPO")) [aWins, dWins] = [true, false];
  if (d.code === johnny && hasTag(g, a.code, "CORPO")) [aWins, dWins] = [false, true];
  let killD = aWins || (tie && !dWins);
  let killA = dWins || (tie && !aWins);
  if (a.code === johnny || d.code === johnny) {
    if (aWins || dWins) {
      killD = aWins;
      killA = dWins;
    }
  }
  say(g, `Combat : ${nm(g, a.code)} (${pa}) contre ${nm(g, d.code)} (${pd})`);
  if (a.psycho) a.psychoTriggered = true;
  if (d.psycho) d.psychoTriggered = true;
  // Protections et effets de défaite en combat.
  if (killD && d.fightProof) killD = false;
  if (killA && a.fightProof) killA = false;
  if (killD && g.players[ap].rebootOptics) {
    killD = false;
    g.players[ap].rebootOptics = false;
  }
  if (killA && g.players[dp].rebootOptics) {
    killA = false;
    g.players[dp].rebootOptics = false;
  }
  const loserEffects = (loserP: PlayerId, loser: UnitInst, winnerUnit: UnitInst, winnerP: PlayerId, killWinner: boolean) => {
    if (killWinner) return true;
    if (loser.code === "cb-maelstrom-zealots") return true;
    if (g.players[loserP].safetyOverride) {
      g.players[loserP].safetyOverride = false;
      return true;
    }
    void winnerUnit;
    void winnerP;
    return false;
  };
  if (dWins || (tie && killA && !killD)) killD = loserEffects(ap, a, d, dp, killD);
  if (aWins || (tie && killD && !killA)) killA = loserEffects(dp, d, a, ap, killA);
  const result: FightResult = { attackerDied: false, defenderDied: false };
  if (killD) result.defenderDied = defeatUnit(g, dp, d.uid, ap);
  if (killA) result.attackerDied = defeatUnit(g, ap, a.uid, dp);
  if (aWins && result.defenderDied) onWinFight(g, ap, a, pa - pd);
  if (dWins && result.attackerDied) onWinFight(g, dp, d, pd - pa);
  return result;
}

function onWinFight(g: GameState, p: PlayerId, u: UnitInst, margin: number) {
  if (!g.players[p].field.includes(u)) return;
  for (const gear of u.gear) if (gear.code === "cb-satori-sword-of-saburo") drawCards(g, p, 1);
  if (u.code === "cb-johnny-silverhand-never-stop-fighting" && !u.readiedAfterWin) {
    u.readiedAfterWin = true;
    u.spent = false;
  }
  if (g.players[p].appetite && margin >= 3 && g.active === p) {
    g.players[p].appetite = false;
    stealGigs(g, p, u, 1);
  }
}

export function runAttack(g: GameState, p: PlayerId, uid: number, target: number | null) {
  const ps = g.players[p];
  const u = ps.field.find((x) => x.uid === uid);
  if (!u) return;
  const dp = opp(p);
  spendUnit(g, p, u);
  u.mustAttack = false;
  const tName = target === null ? "les Gigs" : nm(g, findUnit(g, target)?.u.code ?? "");
  say(g, `${nm(g, u.code)} (J${p}, ${unitPower(g, p, u, { attacking: true })}) attaque ${tName}`);
  g.attack = { attacker: p, unitUid: uid, targetUid: target, redirected: false, stealMinus: 0 };
  // Effets {Attack} de l'Unit et de ses Gear, puis des autres sources (Yorinobu, Saburo…).
  script(u.code).attack?.(g, p, u);
  for (const gear of u.gear.slice()) script(gear.code).attack?.(g, p, u);
  for (const s of sources(g, p)) script(sourceCode(g, p, s)).friendlyAttack?.(g, p, s, u);
  if (g.winner !== null) return finishAttack(g);
  // Réactions du défenseur (plusieurs possibles), si l'attaquant est toujours là.
  for (let k = 0; k < 6 && g.winner === null; k++) {
    if (!ps.field.includes(u)) break;
    const reactions = legalReactions(g, dp);
    if (reactions.length <= 1) break;
    const i = g.agents[dp].chooseReaction(g, dp, reactions);
    const r = reactions[i];
    if (r.k === "pass") break;
    applyReaction(g, dp, r);
  }
  resolveAttackNow(g);
}

/** Fin d'une attaque après les réactions : vol de Gigs ou combat. */
export function resolveAttackNow(g: GameState) {
  const atk = g.attack;
  g.attack = null;
  if (!atk || g.winner !== null) return;
  const p = atk.attacker;
  const u = g.players[p].field.find((x) => x.uid === atk.unitUid);
  if (!u) return;
  if (atk.targetUid === null) {
    g.attack = atk;
    const n = stealCount(g, p, u);
    g.attack = null;
    stealGigs(g, p, u, n);
  } else {
    const t = g.players[opp(p)].field.find((x) => x.uid === atk.targetUid);
    if (t) fight(g, p, u, opp(p), t);
  }
}

function finishAttack(g: GameState) {
  g.attack = null;
}

// ---------- Réactions ----------

export function legalReactions(g: GameState, d: PlayerId): Reaction[] {
  const out: Reaction[] = [{ k: "pass" }];
  const atk = g.attack;
  if (!atk) return out;
  const ps = g.players[d];
  const attacker = g.players[atk.attacker].field.find((x) => x.uid === atk.unitUid);
  const unblockable = attacker && script(attacker.code).unblockable?.(g, atk.attacker, attacker);
  if (!unblockable) {
    for (const u of ps.field) {
      if (!u.spent && isBlocker(g, u) && u.uid !== atk.targetUid) out.push({ k: "block", uid: u.uid });
    }
  }
  if (canCall(g, d) && available(g, d) >= 1) out.push({ k: "call" });
  const seen = new Set<string>();
  for (const code of ps.hand) {
    if (seen.has(code)) continue;
    seen.add(code);
    const df = def(g, code);
    if (!df.quick || df.type !== "Program") continue;
    if (available(g, d) < playCost(g, d, code)) continue;
    for (const c of playChoices(g, d, code)) out.push({ k: "play", code, c });
  }
  for (const s of sources(g, d)) {
    const ab = script(sourceCode(g, d, s)).ability;
    if (!ab?.quick || !abilityUsable(g, d, s)) continue;
    for (const c of ab.choices(g, d, s)) out.push({ k: "ability", src: refOf(s), c });
  }
  return out;
}

export function applyReaction(g: GameState, d: PlayerId, r: Reaction) {
  const atk = g.attack;
  if (r.k === "block" && atk) {
    const u = g.players[d].field.find((x) => x.uid === r.uid);
    if (!u) return;
    spendUnit(g, d, u);
    atk.targetUid = u.uid;
    atk.redirected = true;
    say(g, `J${d} bloque avec ${nm(g, u.code)}`);
    event(g, "block", d, u.code);
    script(u.code).onBlock?.(g, d, u);
    for (const s of sources(g, d)) script(sourceCode(g, d, s)).friendlyBlock?.(g, d, s, u);
  } else if (r.k === "call") {
    callLegend(g, d, false);
  } else if (r.k === "play") {
    playFromHand(g, d, r.code, r.c, false);
  } else if (r.k === "ability") {
    activateAbility(g, d, r.src, r.c);
  }
}

// ---------- Capacités activées ----------

export function abilityUsable(g: GameState, p: PlayerId, s: Source): boolean {
  const ab = script(sourceCode(g, p, s)).ability;
  if (!ab) return false;
  const ps = g.players[p];
  if (!ab.noSpend) {
    if (s.kind === "legend" && ps.legends[s.slot].spent) return false;
    if (s.kind === "unit" && (s.u.spent || s.u.lag)) return false;
    if (s.kind === "gear") {
      if (s.host && (s.host.spent || s.host.lag)) return false;
      if (s.slot !== null && ps.legends[s.slot].spent) return false;
    }
  }
  if (ab.usable && !ab.usable(g, p, s)) return false;
  // Le coût ne peut pas être payé avec la source elle-même (déjà dépensée pour l'effet).
  const selfLegend = !ab.noSpend && s.kind === "legend" ? 1 : 0;
  return available(g, p) - selfLegend >= ab.cost(g, p, s);
}

export function activateAbility(g: GameState, p: PlayerId, ref: SourceRef, c: Choice) {
  const s = resolveRef(g, p, ref);
  if (!s) return;
  const code = sourceCode(g, p, s);
  const ab = script(code).ability;
  if (!ab) return;
  const keep = s.kind === "legend" ? s.slot : null;
  if (!pay(g, p, ab.cost(g, p, s), keep)) return;
  if (!ab.noSpend) {
    if (s.kind === "legend") spendLegend(g, p, s.slot);
    else if (s.kind === "unit") spendUnit(g, p, s.u);
    else if (s.host) spendUnit(g, p, s.host);
    else if (s.slot !== null) spendLegend(g, p, s.slot);
  }
  say(g, `J${p} utilise ${nm(g, code)}${describeChoice(g, c)}`);
  event(g, "ability", p, code);
  ab.run(g, p, s, c);
}

// ---------- Actions de phase principale ----------

export function playChoices(g: GameState, p: PlayerId, code: string): Choice[] {
  const d = def(g, code);
  const sc = script(code);
  if (d.type === "Gear") return sc.hosts ? sc.hosts(g, p) : gearHosts(g, p);
  return sc.choices ? sc.choices(g, p) : [{}];
}

export function legalActions(g: GameState): Action[] {
  const p = g.active;
  const ps = g.players[p];
  const out: Action[] = [];
  const mustAttack = ps.field.some((u) => u.mustAttack && canAttack(g, p, u) && attackTargets(g, p, u).length > 0);
  if (!mustAttack) out.push({ k: "end" });
  const avail = available(g, p);
  const seen = new Set<string>();
  for (const code of ps.hand) {
    if (seen.has(code)) continue;
    seen.add(code);
    const d = def(g, code);
    if (!ps.sold && d.sell) out.push({ k: "sell", code });
    if (d.type === "Legend") continue;
    if (avail < playCost(g, p, code)) continue;
    if (script(code).playable && !script(code).playable?.(g, p)) continue;
    for (const c of playChoices(g, p, code)) out.push({ k: "play", code, c });
  }
  if (canCall(g, p) && avail >= 1) out.push({ k: "call" });
  ps.legends.forEach((l, slot) => {
    if (l.zone !== "area" || !l.faceUp || !def(g, l.code).goSolo) return;
    // La Legend peut se dépenser elle-même pour payer son Go Solo (FAQ officielle).
    if (avail >= goSoloCost(g, p, slot)) out.push({ k: "solo", slot });
  });
  for (const s of sources(g, p)) {
    const ab = script(sourceCode(g, p, s)).ability;
    if (!ab || !abilityUsable(g, p, s)) continue;
    for (const c of ab.choices(g, p, s)) out.push({ k: "ability", src: refOf(s), c });
  }
  for (const u of ps.field) {
    if (!canAttack(g, p, u)) continue;
    for (const t of attackTargets(g, p, u)) out.push({ k: "attack", uid: u.uid, target: t });
  }
  return out;
}

export function applyAction(g: GameState, a: Action) {
  const p = g.active;
  const ps = g.players[p];
  switch (a.k) {
    case "end":
      endTurn(g);
      return;
    case "sell": {
      const i = ps.hand.indexOf(a.code);
      if (i < 0 || ps.sold) return;
      ps.hand.splice(i, 1);
      ps.eddies++;
      ps.eddiesReady++;
      ps.sold = true;
      say(g, `J${p} vend ${nm(g, a.code)} (Eddies ${ps.eddies})`);
      event(g, "sell", p, a.code);
      return;
    }
    case "call":
      callLegend(g, p, false);
      return;
    case "play":
      playFromHand(g, p, a.code, a.c, false);
      return;
    case "solo":
      goSolo(g, p, a.slot);
      return;
    case "ability":
      activateAbility(g, p, a.src, a.c);
      return;
    case "attack":
      runAttack(g, p, a.uid, a.target);
      return;
  }
}

export function goSolo(g: GameState, p: PlayerId, slot: number) {
  const ps = g.players[p];
  const l = ps.legends[slot];
  if (!pay(g, p, goSoloCost(g, p, slot))) return;
  l.zone = "field";
  const u = newUnit(g, l.code);
  u.legendSlot = slot;
  u.lag = false;
  u.spent = false;
  u.gear = l.gear;
  l.gear = [];
  ps.field.push(u);
  say(g, `J${p} : ${nm(g, l.code)} passe en Go Solo`);
  event(g, "solo", p, l.code);
  script(l.code).play?.(g, p, {}, u);
}

// ---------- Boucle de partie ----------

export function runGame(g: GameState): GameState {
  startGame(g);
  let guard = 0;
  while (g.winner === null && !g.draw && guard++ < 5000) {
    const actions = legalActions(g);
    const i = actions.length === 1 ? 0 : g.agents[g.active].chooseMain(g, g.active, actions);
    applyAction(g, actions[i]);
  }
  if (guard >= 5000) g.draw = true;
  return g;
}
