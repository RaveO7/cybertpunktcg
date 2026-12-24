// Import quotidien du prix le plus bas des annonces CardNexus (en €), affiché à côté du bouton d'achat.
// La clé CARDNEXUS_API_KEY ne sort jamais du serveur : elle n'est envoyée qu'à l'API, jamais journalisée.
import type { PrismaClient } from "@prisma/client";
import type { z } from "zod";
import { matchCardnexusPrices } from "../cardnexus/match";
import {
  cardnexusFeedSchema,
  cardnexusGamesSchema,
  cardnexusPriceSchema,
  cardnexusProductSchema,
  parseCardnexusFeed,
} from "../cardnexus/parse";

const API_BASE = "https://public-api.cardnexus.com/v1";
export const CARDNEXUS_SOURCE = "cardnexus";
export const CARDNEXUS_KIND = "low";

async function fetchApi<T extends z.ZodType>(path: string, apiKey: string, schema: T): Promise<z.infer<T>> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`CardNexus : HTTP ${response.status} (${path})`);
  return schema.parse(await response.json());
}

async function downloadFeed<T extends z.ZodType>(gameId: string, feed: "catalog" | "prices", apiKey: string, schema: T) {
  const path = `/feeds/${encodeURIComponent(gameId)}/${feed}`;
  const { url, lastRefreshedAt } = await fetchApi(path, apiKey, cardnexusFeedSchema);
  // Lien signé : téléchargé sans la clé, et absent du message d'erreur.
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`CardNexus : HTTP ${response.status} (fichier ${feed})`);
  return { records: parseCardnexusFeed(new Uint8Array(await response.arrayBuffer()), schema), refreshedAt: new Date(lastRefreshedAt) };
}

/** Télécharge les prix CardNexus et remplace ceux en base. Une carte sans annonce n'a plus de prix. */
export async function importCardnexusPrices(prisma: PrismaClient, apiKey: string) {
  const games = await fetchApi("/games", apiKey, cardnexusGamesSchema);
  const game = games.data.find((entry) => /cyberpunk/i.test(entry.name));
  if (!game) throw new Error("CardNexus : jeu Cyberpunk introuvable");
  const [catalog, prices, printings] = await Promise.all([
    downloadFeed(game.id, "catalog", apiKey, cardnexusProductSchema),
    downloadFeed(game.id, "prices", apiKey, cardnexusPriceSchema),
    prisma.printing.findMany({ where: { isActive: true }, select: { id: true, language: true, cardmarketProductId: true } }),
  ]);
  const { assignments, linked } = matchCardnexusPrices(catalog.records, prices.records, printings);
  // Aucune impression reliée : données inattendues, on garde les derniers prix connus.
  if (linked === 0) throw new Error("CardNexus : aucun produit relié à une impression");

  const source = await prisma.priceSource.upsert({
    where: { code: CARDNEXUS_SOURCE },
    update: {},
    create: { code: CARDNEXUS_SOURCE, name: "CardNexus" },
  });
  const rows = assignments.map((assignment) => ({
    ...assignment,
    sourceId: source.id,
    kind: CARDNEXUS_KIND,
    currency: "EUR",
    updatedAt: prices.refreshedAt,
  }));
  await prisma.$transaction(async (tx) => {
    await tx.price.deleteMany({ where: { sourceId: source.id, kind: CARDNEXUS_KIND } });
    for (let index = 0; index < rows.length; index += 200) {
      await tx.price.createMany({ data: rows.slice(index, index + 200) });
    }
  });
  return { productsRead: catalog.records.length, printingsLinked: linked, printingsPriced: rows.length };
}
