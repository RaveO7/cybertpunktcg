import { getLocale, getMessages, getTimeZone } from "next-intl/server";
import { AdminStatistics } from "@/components/admin-stats/AdminStatistics";
import { CLIENT_BLOCKS, pickBlocks } from "@/i18n/client-messages";
import { IntlClientProvider } from "@/i18n/IntlClientProvider";
import { filtersFromParams } from "@/lib/admin-stats/filters";
import { PERIOD_DAYS, type PeriodDays } from "@/lib/admin-stats/period";
import { privateMetadata } from "@/lib/seo/metadata";

// Page d'administration, derrière connexion : jamais indexée.
export const metadata = privateMetadata;

const DEFAULT_DAYS: PeriodDays = 30;

export default async function AdminStatisticsPage({ searchParams }: PageProps<"/[locale]/admin/statistiques">) {
  const params = await searchParams;
  const days = PERIOD_DAYS.find((value) => String(value) === params.jours) ?? DEFAULT_DAYS;
  // Un même paramètre répété : seule la première valeur compte.
  const filters = filtersFromParams(new URLSearchParams(Object.entries(params).flatMap(([key, value]) => (typeof value === "string" ? [[key, value]] : value ? [[key, value[0]]] : []))));
  // Textes de la page transmis au navigateur sur cette page seulement.
  const messages = pickBlocks(await getMessages(), [...CLIENT_BLOCKS, "adminStats"]);
  return (
    <IntlClientProvider locale={await getLocale()} messages={messages} timeZone={await getTimeZone()}>
      <AdminStatistics initialDays={days} initialFilters={filters} />
    </IntlClientProvider>
  );
}
