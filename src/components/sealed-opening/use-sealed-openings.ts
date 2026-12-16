"use client";

import { useCollection } from "@/components/CollectionProvider";
import { useCachedJson } from "@/components/data-cache";
import { api, type Parsed } from "@/lib/client/api";
import type { SealedOpeningDTO } from "@/lib/types";

const OPENINGS_URL = "/api/sealed-openings";

type OpeningsBody = Parsed<"sealedOpeningsSchema">;
type Mutation = Parsed<"sealedOpeningMutationSchema">;

export type OpeningContents = { printingId: string; conditionCode: string; quantity: number }[];

/** Plus récente d'abord, comme le journal du serveur. */
function byNewest(openings: SealedOpeningDTO[]) {
  return [...openings].sort((left, right) => right.openedAt.localeCompare(left.openedAt));
}

/**
 * Ouvertures du compte et actions d'ouverture. Toujours en ligne (jamais en file hors ligne) : un échec,
 * réseau compris, remonte à l'écran. Les lignes de collection modifiées par le serveur sont appliquées.
 */
export function useSealedOpenings() {
  const { user, applyLines } = useCollection();
  const { data, error, mutate, retry } = useCachedJson(user ? OPENINGS_URL : null, "sealedOpeningsSchema");

  function apply(result: Mutation, update: (openings: SealedOpeningDTO[]) => SealedOpeningDTO[]) {
    applyLines(result.items, result.deletedIds);
    mutate((current: OpeningsBody | undefined) => ({ openings: byNewest(update(current?.openings ?? [])) }));
  }

  return {
    openings: data?.openings ?? null,
    error,
    retry,
    async open(input: { collectionItemId: string; openedAt: string; contents: OpeningContents; addToCollection: boolean }) {
      const result = await api(OPENINGS_URL, { method: "POST", body: input, schema: "sealedOpeningMutationSchema" });
      const opening = result.opening;
      apply(result, (openings) => (opening ? [opening, ...openings] : openings));
    },
    async update(id: string, input: { openedAt: string; contents: OpeningContents; addToCollection: boolean }) {
      const result = await api(`${OPENINGS_URL}/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: input,
        schema: "sealedOpeningMutationSchema",
      });
      const opening = result.opening;
      apply(result, (openings) => (opening ? openings.map((entry) => (entry.id === id ? opening : entry)) : openings));
    },
    async cancel(id: string) {
      const result = await api(`${OPENINGS_URL}/${encodeURIComponent(id)}`, {
        method: "DELETE",
        schema: "sealedOpeningMutationSchema",
      });
      apply(result, (openings) => openings.filter((entry) => entry.id !== id));
    },
  };
}
