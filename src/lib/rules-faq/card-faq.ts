// Questions de la FAQ officielle par carte (anglais seulement, version qui fait foi). Fichier généré par
// `npx tsx scripts/import-rules-faq.ts`, versionné : la fiche n'appelle aucune API au rendu.

import data from "@/lib/rules-faq/card-faq.json";

export const RULES_FAQ_URL = "https://cyberpunktcg.com/rules-faq";

export type FaqEntry = { question: string; answer: string };
export type CardFaqFile = { updatedAt: string; cards: Record<string, FaqEntry[]> };

const faq: CardFaqFile = data;

export function cardFaq(slug: string): FaqEntry[] {
  return faq.cards[slug] ?? [];
}

export const cardFaqUpdatedAt = faq.updatedAt;

export type FaqSegment = { kind: "text"; text: string } | { kind: "keyword"; text: string };

/** « [GO SOLO] », « [Spend Icon:] » : mots-clés entre crochets mis à part (sans le deux-points final). */
export function faqSegments(text: string): FaqSegment[] {
  return text
    .split(/(\[[^\]]+\])/)
    .filter((part) => part !== "")
    .map((part) =>
      /^\[[^\]]+\]$/.test(part) ? { kind: "keyword", text: part.slice(1, -1).replace(/:\s*$/, "").trim() } : { kind: "text", text: part },
    );
}
