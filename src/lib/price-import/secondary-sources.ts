// Sources complémentaires de l'import quotidien : taux BCE et prix TCGplayer. Chacune est indépendante :
// son échec est signalé sans bloquer l'autre ni l'import Cardmarket (les dernières valeurs connues restent).
import type { PrismaClient } from "@prisma/client";
import { reportError } from "../monitoring";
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
  return { exchangeRates, tcgplayer, changed: exchangeRates.status === "imported" || tcgplayer.status === "imported" };
}
