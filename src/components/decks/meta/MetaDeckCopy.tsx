"use client";

import { useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { useDecks } from "@/components/decks/hooks";
import { CopyDeckButton } from "@/components/decks/meta/CopyDeckButton";
import { useSessionHint } from "@/components/decks/meta/use-session-hint";
import type { DeckEntry } from "@/lib/deck-rules";

/** Copie d'un deck méta ou préconstruit depuis sa page ; visiteur : invitation à se connecter. */
export function MetaDeckCopy({
  name,
  cards,
  sideboard,
  unknownCopies,
}: {
  name: string;
  cards: DeckEntry[];
  sideboard: DeckEntry[];
  unknownCopies: number;
}) {
  const t = useTranslations("decks");
  const { user } = useCollection();
  const { create } = useDecks();
  useSessionHint();
  if (!user) return <p className="text-xs text-muted">{t("copyToMyDecksLogin")}</p>;
  return <CopyDeckButton className="sm:max-w-xs" unknownCopies={unknownCopies} onCopy={async () => (await create({ name, cards, sideboard })).id} />;
}
