// Questions de la FAQ officielle par carte (anglais seulement, version qui fait foi). Fichier généré par
// `npx tsx scripts/import-rules-faq.ts`, versionné : la fiche n'appelle aucune API au rendu.

import data from "@/lib/rules-faq/card-faq.json";

export const RULES_FAQ_URL = "https://cyberpunktcg.com/rules-faq";

export type FaqEntry = { question: string; answer: string };
export type CardFaqFile = { updatedAt: string; cards: Record<string, FaqEntry[]>; game: FaqEntry[] };

const faq: CardFaqFile = data;

export function cardFaq(slug: string): FaqEntry[] {
  return faq.cards[slug] ?? [];
}

/** « [Spend Icon:] », « [GO SOLO] », « {Spend} » → « spend », « go solo ». */
function keywordKey(raw: string) {
  return raw
    .toLowerCase()
    .replace(/:\s*$/, "")
    .replace(/\bicon\b/, "")
    .trim();
}

/**
 * Ce qu'une question générale exige du texte de la carte : tous ses mots-clés entre crochets (« [QUICK] …
 * [Spend Icon:] » ne vaut que pour une carte qui a les deux), ou, sans mot-clé, la formule citée entre
 * guillemets (« "adjust a Gig by up to X" » → « adjust a gig by up to »).
 */
function gameEntryNeeds(question: string): { keywords: string[] } | { phrase: string } | null {
  const keywords = [...question.matchAll(/\[([^\]]+)\]/g)].map((match) => keywordKey(match[1]));
  if (keywords.length > 0) return { keywords: [...new Set(keywords)] };
  const quoted = question.match(/"([^"]+)"/);
  return quoted ? { phrase: quoted[1].replace(/\s+X$/, "").toLowerCase() } : null;
}

/** Questions générales de la FAQ qui concernent une carte, d'après son texte de règles anglais. */
export function gameFaqFor(rulesText: string | null): FaqEntry[] {
  if (!rulesText) return [];
  const text = rulesText.toLowerCase();
  const cardKeywords = new Set([...rulesText.matchAll(/\{([^}]+)\}/g)].map((match) => keywordKey(match[1])));
  return faq.game.filter((entry) => {
    const needs = gameEntryNeeds(entry.question);
    if (!needs) return false;
    return "keywords" in needs ? needs.keywords.every((keyword) => cardKeywords.has(keyword)) : text.includes(needs.phrase);
  });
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
