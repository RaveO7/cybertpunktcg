// Sources complémentaires de l'import quotidien : taux BCE, prix TCGplayer et CardNexus. Chacune est indépendante :
// son échec est signalé sans bloquer les autres ni l'import Cardmarket (les dernières valeurs connues restent).
import type { PrismaClient } from "@prisma/client";
import { reportError } from "../monitoring";
import { importCardnexusPrices } from "./cardnexus";
import { importExchangeRates } from "./exchange-rates";
import { importTcgplayerPrices } from "./tcgplayer";

type Outcome<T> = { status: "imported"; report: T } | { status: "error" };

async function attempt<T>(source: string, run: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return { status: "imported", report: await run() };
  } catch (error) {
    await reportError(source, error);
    return { status: "error" };
  }
}

export async function importSecondarySources(prisma: PrismaClient) {
  const exchangeRates = await attempt("import-exchange-rates", async () => ({ rates: await importExchangeRates(prisma) }));
  const tcgplayer = await attempt("import-tcgplayer", () => importTcgplayerPrices(prisma));
  // Sans clé (développement, preview), CardNexus n'est pas en panne : son import est simplement ignoré.
  const apiKey = process.env.CARDNEXUS_API_KEY?.trim();
  const cardnexus = apiKey
    ? await attempt("import-cardnexus", () => importCardnexusPrices(prisma, apiKey))
    : { status: "skipped" as const };
  const changed = [exchangeRates, tcgplayer, cardnexus].some((outcome) => outcome.status === "imported");
  return { exchangeRates, tcgplayer, cardnexus, changed };
}
