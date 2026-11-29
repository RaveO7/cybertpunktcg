import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cardFaq, faqSegments, gameFaqFor } from "../../src/lib/rules-faq/card-faq";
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
  it("groupe les questions des cartes par slug et garde les questions générales, dans l'ordre officiel", () => {
    const response = faqResponseSchema.parse({
      game: { code: "cyberpunk" },
      updated_at: "2026-11-09T15:28:32.570Z",
      items: [
        item({ scope: "game", card: null, question: "Can I use [QUICK]?", sort_order: 300 }),
        item({ scope: "game", card: null, question: "Can I use [BLOCKER]?", sort_order: 200 }),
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
      game: [
        { question: "Can I use [BLOCKER]?", answer: "Yes." },
        { question: "Can I use [QUICK]?", answer: "Yes." },
      ],
    });
  });

  it("montre une question générale aux cartes qui ont tous ses mots-clés, ou la formule citée", () => {
    const questions = (rules: string | null) => gameFaqFor(rules).map((entry) => entry.question);
    const blocker = questions("{Blocker}\n{Play} Draw 1.");
    assert.ok(blocker.some((question) => question.startsWith("Can I use a Unit's [BLOCKER]")));
    assert.ok(blocker.some((question) => question.includes("[Play]")));
    assert.ok(!blocker.some((question) => question.includes("[GO SOLO]")));
    // « [QUICK] … [Spend Icon:] » exige les deux mots-clés.
    const quickSpend = (list: string[]) => list.some((question) => question.startsWith("Does [QUICK] allow me to use [Spend Icon:]"));
    assert.ok(!quickSpend(questions("{Quick} Draw 1.")));
    assert.ok(quickSpend(questions("{Quick}\n{Spend} Draw 1.")));
    // Sans mot-clé : la formule entre guillemets (« "adjust a Gig by up to X" »).
    assert.ok(questions("Adjust a Gig by up to 1.").some((question) => question.includes("adjust a Gig by 0")));
    assert.deepEqual(questions(null), []);
    assert.deepEqual(questions("Draw 1."), []);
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
