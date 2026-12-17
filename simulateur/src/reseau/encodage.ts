// Encodage creux d'une position vue par un joueur et des actions légales, entrée des réseaux politique/valeur.
// Seul ce que voit le joueur est encodé : sa main et ses Legends, les zones publiques ; de la main et du deck
// adverses, seulement leur nombre de cartes. Les cartes sont indexées dans un vocabulaire figé, enregistré avec
// le modèle (un code absent du vocabulaire est ignoré).
import { opp } from "../engine";
import { features } from "../ia";
import type { Action, GameState, PlayerId } from "../types";

export type Vocab = { codes: string[]; index: Map<string, number> };

export function makeVocab(codes: string[]): Vocab {
  return { codes, index: new Map(codes.map((c, i) => [c, i])) };
}

/** Vocabulaire par défaut : tous les codes de cartes connus, triés. */

export type Sparse = { idx: number[]; val: number[] };

const ZONES = [
  "ma main",
  "mon terrain prêt",
  "mon terrain épuisé",
  "terrain adverse prêt",
  "terrain adverse épuisé",
  "mes Gear",
  "Gear adverses",
  "mes Legends face visible",
  "mes Legends face cachée",
  "mes Legends en jeu",
  "Legends adverses visibles",
  "ma défausse",
  "défausse adverse",
] as const;

export const SCALAIRES = 33;
export const inputSize = (v: Vocab) => SCALAIRES + ZONES.length * v.codes.length;

const ACTION_TYPES = ["end", "sell", "call", "play", "solo", "ability", "attack"] as const;
const MODES = 4;
const GIG_CHOICES = 7;
export const actionSize = (v: Vocab) => ACTION_TYPES.length + 2 * v.codes.length + 3 + MODES + GIG_CHOICES;

function scalars(g: GameState, p: PlayerId): number[] {
  const me = g.players[p];
  const them = g.players[opp(p)];
  const sum = (dice: { value: number }[]) => dice.reduce((s, d) => s + d.value, 0) / 20;
  return [
    ...features(g, p),
    g.turn / 20,
    g.first === p ? 1 : 0,
    me.eddiesReady,
    me.fixer.length,
    them.fixer.length,
    me.deck.length / 40,
    them.deck.length / 40,
    sum(me.gigs) - sum(them.gigs),
  ];
}

/** Position vue par p : SCALAIRES valeurs denses, puis un sac de cartes par zone. */
export function encodeState(g: GameState, p: PlayerId, v: Vocab): Sparse {
  const out: Sparse = { idx: [], val: [] };
  const s = scalars(g, p);
  if (s.length !== SCALAIRES) throw new Error(`Encodage : ${s.length} scalaires au lieu de ${SCALAIRES}`);
  s.forEach((x, i) => {
    if (x !== 0) {
      out.idx.push(i);
      out.val.push(x);
    }
  });
  const counts = new Map<number, number>();
  const add = (zone: number, code: string) => {
    const i = v.index.get(code);
    if (i === undefined) return;
    const k = SCALAIRES + zone * v.codes.length + i;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  };
  const me = g.players[p];
  const them = g.players[opp(p)];
  for (const c of me.hand) add(0, c);
  for (const u of me.field) {
    add(u.spent ? 2 : 1, u.code);
    for (const x of u.gear) add(5, x.code);
  }
  for (const u of them.field) {
    add(u.spent ? 4 : 3, u.code);
    for (const x of u.gear) add(6, x.code);
  }
  for (const l of me.legends) {
    for (const x of l.gear) add(5, x.code);
    if (l.zone === "field") add(9, l.code);
    else if (l.zone === "area") add(l.faceUp ? 7 : 8, l.code);
  }
  for (const l of them.legends) {
    for (const x of l.gear) add(6, x.code);
    if (l.faceUp || l.zone !== "area") add(10, l.code);
  }
  for (const c of me.trash) add(11, c);
  for (const c of them.trash) add(12, c);
  for (const [k, n] of [...counts].sort((a, b) => a[0] - b[0])) {
    out.idx.push(k);
    out.val.push(n);
  }
  return out;
}

function unitCode(g: GameState, uid: number | undefined): string | null {
  if (uid === undefined) return null;
  for (const ps of g.players) {
    const u = ps.field.find((x) => x.uid === uid);
    if (u) return u.code;
  }
  return null;
}

function gearCode(g: GameState, p: PlayerId, uid: number): string | null {
  const me = g.players[p];
  return [...me.field.flatMap((u) => u.gear), ...me.legends.flatMap((l) => l.gear)].find((x) => x.uid === uid)?.code ?? null;
}

/** Action légale de p : type, carte qui agit, cible (carte, amie / adverse / Gigs), mode et dé choisi. */
export function encodeAction(g: GameState, p: PlayerId, a: Action, v: Vocab): Sparse {
  const V = v.codes.length;
  const idx: number[] = [ACTION_TYPES.indexOf(a.k)];
  const card = (code: string | null) => {
    const i = code === null ? undefined : v.index.get(code);
    if (i !== undefined) idx.push(ACTION_TYPES.length + i);
  };
  const target = (code: string | null) => {
    const i = code === null ? undefined : v.index.get(code);
    if (i !== undefined) idx.push(ACTION_TYPES.length + V + i);
  };
  const kindBase = ACTION_TYPES.length + 2 * V;
  const me = g.players[p];
  if (a.k === "sell" || a.k === "play") card(a.code);
  if (a.k === "solo") card(me.legends[a.slot]?.code ?? null);
  if (a.k === "attack") {
    card(unitCode(g, a.uid));
    if (a.target === null) idx.push(kindBase);
    else {
      target(unitCode(g, a.target));
      idx.push(kindBase + 2);
    }
  }
  if (a.k === "ability") {
    const s = a.src;
    card(s.kind === "legend" ? (me.legends[s.slot]?.code ?? null) : s.kind === "unit" ? unitCode(g, s.uid) : gearCode(g, p, s.uid));
  }
  if (a.k === "play" || a.k === "ability") {
    const c = a.c;
    if (c.uid !== undefined) {
      target(unitCode(g, c.uid));
      idx.push(kindBase + (c.owner === undefined || c.owner === p ? 1 : 2));
    }
    if (c.code !== undefined) target(c.code);
    if (c.mode !== undefined && c.mode < MODES) idx.push(kindBase + 3 + c.mode);
    if (c.gig !== undefined && c.gig < GIG_CHOICES) idx.push(kindBase + 3 + MODES + c.gig);
  }
  const uniq = [...new Set(idx)].sort((x, y) => x - y);
  return { idx: uniq, val: uniq.map(() => 1) };
}
