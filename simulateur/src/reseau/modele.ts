// Inférence des réseaux politique/valeur entraînés en PyTorch (entrainer.py), en TypeScript pur : une position à
// la fois dans chaque fil de calcul, sans dépendance native. Tronc : couche creuse (somme de lignes) → H1 → ReLU
// → H2 → ReLU ; valeur : σ(w·h + b) ; politique : logit d'une action = ⟨h, plongement creux de l'action⟩.
import { z } from "zod";
import { actionSize, inputSize, makeVocab, type Sparse, type Vocab } from "./encodage";

const f32 = z.string().transform((s) => {
  const b = Buffer.from(s, "base64");
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
});

const modeleSchema = z.object({
  version: z.literal(1),
  vocab: z.array(z.string()),
  h1: z.number().int().positive(),
  h2: z.number().int().positive(),
  /** Poids en float32 petit-boutiste, encodés en base64 ; matrices en lignes (entrée × sortie). */
  poids: z.object({ W1: f32, b1: f32, W2: f32, b2: f32, wv: f32, bv: f32, Wa: f32, ba: f32 }),
});

export type Modele = { vocab: Vocab; D: number; A: number; h1: number; h2: number; p: z.infer<typeof modeleSchema>["poids"] };

export function lireModele(json: unknown): Modele {
  const m = modeleSchema.parse(json);
  const vocab = makeVocab(m.vocab);
  const D = inputSize(vocab);
  const A = actionSize(vocab);
  const expect = { W1: D * m.h1, b1: m.h1, W2: m.h1 * m.h2, b2: m.h2, wv: m.h2, bv: 1, Wa: A * m.h2, ba: m.h2 };
  for (const [k, n] of Object.entries(expect)) {
    const got = m.poids[k as keyof typeof expect].length;
    if (got !== n) throw new Error(`Modèle incohérent : ${k} a ${got} valeurs au lieu de ${n}`);
  }
  return { vocab, D, A, h1: m.h1, h2: m.h2, p: m.poids };
}

/** Représentation h de la position (dimension h2). */
export function tronc(m: Modele, x: Sparse): Float32Array {
  const { W1, b1, W2, b2 } = m.p;
  const a1 = Float32Array.from(b1);
  for (let k = 0; k < x.idx.length; k++) {
    const row = x.idx[k] * m.h1;
    const v = x.val[k];
    for (let j = 0; j < m.h1; j++) a1[j] += v * W1[row + j];
  }
  const h = Float32Array.from(b2);
  for (let j = 0; j < m.h1; j++) {
    const a = a1[j];
    if (a <= 0) continue;
    const row = j * m.h2;
    for (let k = 0; k < m.h2; k++) h[k] += a * W2[row + k];
  }
  for (let k = 0; k < m.h2; k++) if (h[k] < 0) h[k] = 0;
  return h;
}

/** Probabilité de gagner estimée depuis h. */
export function valeur(m: Modele, h: Float32Array): number {
  let s = m.p.bv[0];
  for (let k = 0; k < m.h2; k++) s += m.p.wv[k] * h[k];
  return 1 / (1 + Math.exp(-s));
}

/** Logits des actions (avant softmax). */
export function logits(m: Modele, h: Float32Array, actions: Sparse[]): number[] {
  const { Wa, ba } = m.p;
  return actions.map((a) => {
    const e = Float32Array.from(ba);
    for (let k = 0; k < a.idx.length; k++) {
      const row = a.idx[k] * m.h2;
      for (let j = 0; j < m.h2; j++) e[j] += a.val[k] * Wa[row + j];
    }
    let s = 0;
    for (let j = 0; j < m.h2; j++) s += h[j] * e[j];
    return s;
  });
}

export function softmax(xs: number[]): number[] {
  const max = Math.max(...xs);
  const ex = xs.map((x) => Math.exp(x - max));
  const total = ex.reduce((s, x) => s + x, 0);
  return ex.map((x) => x / total);
}
