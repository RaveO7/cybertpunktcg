// Rapprochement des cartes d'un deck méta avec le catalogue (cf. specs/decks/meta). Le site désigne une
// carte par `cb-<nom-sous-titre>` : notre slug quand il coïncide, sinon la même normalisation que
// `parseDeckText` (accents, ponctuation et espaces ignorés), à condition qu'une seule carte corresponde.

import { createHash } from "node:crypto";
import { normalizeText } from "@/lib/cards/search";
import type { CardDTO } from "@/lib/types";
import type { ParsedMetaDeck } from "./parse";

export type MetaDeckLine = { cardId: string; unknownName: null; quantity: number } | { cardId: null; unknownName: string; quantity: number };

type CatalogCard = Pick<CardDTO, "id" | "slug" | "name" | "subname">;

const compact = (value: string) => normalizeText(value).replace(/ /g, "");

/** Nom lisible d'une carte introuvable : « cb-some-new-card » → « some new card ». */
const readableName = (code: string) => code.replace(/^cb-/, "").replace(/-+/g, " ").trim().slice(0, 200);

export function createCardMatcher(catalog: CatalogCard[]) {
  const bySlug = new Map(catalog.map((card) => [card.slug, card.id]));
  const byKey = new Map<string, string[]>();
  for (const card of catalog) {
    const key = compact(`${card.name} ${card.subname ?? ""}`);
    byKey.set(key, [...(byKey.get(key) ?? []), card.id]);
  }
  return (cards: ParsedMetaDeck["cards"]): MetaDeckLine[] => {
    const lines = new Map<string, MetaDeckLine>();
    for (const { code, quantity } of cards) {
      const slug = code.replace(/^cb-/, "");
      const candidates = byKey.get(compact(slug));
      const cardId = bySlug.get(slug) ?? (candidates?.length === 1 ? candidates[0] : null);
      const key = cardId ?? `?${slug}`;
      const previous = lines.get(key)?.quantity ?? 0;
      lines.set(
        key,
        cardId
          ? { cardId, unknownName: null, quantity: previous + quantity }
          : { cardId: null, unknownName: readableName(code), quantity: previous + quantity },
      );
    }
    return [...lines.values()];
  };
}

const entry = (line: MetaDeckLine) => `${line.cardId ?? `?${line.unknownName}`}:${line.quantity}`;

/**
 * Empreinte d'une liste : identique pour les mêmes cartes et quantités, quel que soit l'ordre. Le sideboard
 * compte (préfixe `side:`) ; sans sideboard, l'empreinte reste celle d'avant son import.
 */
export function deckFingerprint(lines: MetaDeckLine[], sideboard: MetaDeckLine[]) {
  const entries = [...lines.map(entry), ...sideboard.map((line) => `side:${entry(line)}`)].sort();
  return createHash("sha256").update(entries.join(",")).digest("hex");
}
