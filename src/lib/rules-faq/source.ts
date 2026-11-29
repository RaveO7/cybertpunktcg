// FAQ officielle de Cyberpunk TCG (cyberpunktcg.com/rules-faq), servie par l'API netdeck.gg qui alimente
// le site officiel. Seules les questions propres à une carte sont gardées : elles répondent aux recherches
// des joueurs sur une carte précise (« Afterparty at Lizzie's : pioche-t-on si l'on ajuste de 0 ? »).

import { z } from "zod";
import type { CardFaqFile, FaqEntry } from "@/lib/rules-faq/card-faq";

export const FAQ_API_URL = "https://api.netdeck.gg/api/faqs/cyberpunk";

const faqItemSchema = z.object({
  scope: z.string(),
  question: z.string().trim().min(1).max(2000),
  answer: z.string().trim().min(1).max(4000),
  sort_order: z.number(),
  card: z.object({ slug: z.string().min(1).max(200) }).nullable(),
});

export const faqResponseSchema = z.object({
  updated_at: z.iso.datetime({ offset: true }),
  items: z.array(faqItemSchema),
});

export type FaqResponse = z.output<typeof faqResponseSchema>;

/** Questions des cartes, groupées par slug dans l'ordre officiel ; clés triées pour un fichier stable. */
export function cardFaqFile(response: FaqResponse): CardFaqFile {
  const bySlug = new Map<string, { order: number; entry: FaqEntry }[]>();
  for (const item of response.items) {
    if (item.scope !== "card" || !item.card) continue;
    const list = bySlug.get(item.card.slug) ?? [];
    list.push({ order: item.sort_order, entry: { question: item.question, answer: item.answer } });
    bySlug.set(item.card.slug, list);
  }
  const cards: Record<string, FaqEntry[]> = {};
  for (const slug of [...bySlug.keys()].sort()) {
    cards[slug] = bySlug.get(slug)!.sort((a, b) => a.order - b.order).map(({ entry }) => entry);
  }
  return { updatedAt: response.updated_at, cards };
}
