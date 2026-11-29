import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cardFaq, faqSegments } from "../../src/lib/rules-faq/card-faq";
import { cardFaqFile, faqResponseSchema } from "../../src/lib/rules-faq/source";

const item = (overrides: Record<string, unknown>) => ({
  id: "x",
  scope: "card",
  question: "Q?",
  answer: "Yes.",
  sort_order: 100,
  published_at: "2026-09-04T22:57:19.946Z",
  card: { id: "c", slug: "afterparty-at-lizzie-s", name: "Afterparty at Lizzie's" },
  ...overrides,
});

describe("FAQ officielle des cartes", () => {
  it("garde les questions des cartes, groupées par slug dans l'ordre officiel", () => {
    const response = faqResponseSchema.parse({
      game: { code: "cyberpunk" },
      updated_at: "2026-11-09T15:28:32.570Z",
      items: [
        item({ scope: "game", card: null, question: "Can I use [BLOCKER]?" }),
        item({ question: "Second?", sort_order: 200 }),
        item({ question: "First?", sort_order: 100 }),
        item({ question: "Other?", card: { slug: "adrenaline-converter" } }),
      ],
    });
    assert.deepEqual(cardFaqFile(response), {
      updatedAt: "2026-11-09T15:28:32.570Z",
      cards: {
        "adrenaline-converter": [{ question: "Other?", answer: "Yes." }],
        "afterparty-at-lizzie-s": [
          { question: "First?", answer: "Yes." },
          { question: "Second?", answer: "Yes." },
        ],
      },
    });
  });

  it("refuse une réponse de l'API sans questions lisibles", () => {
    assert.equal(faqResponseSchema.safeParse({ updated_at: "2026-11-09T15:28:32.570Z", items: [item({ question: "" })] }).success, false);
  });

  it("met à part les mots-clés entre crochets, sans le deux-points de l'icône", () => {
    assert.deepEqual(faqSegments("Use its [Spend Icon:] after [GO SOLO]?"), [
      { kind: "text", text: "Use its " },
      { kind: "keyword", text: "Spend Icon" },
      { kind: "text", text: " after " },
      { kind: "keyword", text: "GO SOLO" },
      { kind: "text", text: "?" },
    ]);
  });

  it("répond à la question cherchée sur Google pour Afterparty at Lizzie's", () => {
    const entries = cardFaq("afterparty-at-lizzie-s");
    assert.ok(entries.some((entry) => /choose 0 when adjusting a Gig/.test(entry.question) && entry.answer === "Yes."));
    assert.deepEqual(cardFaq("carte-inconnue"), []);
  });
});
