import { getLocale, getMessages, getTimeZone } from "next-intl/server";
import { ClickMap } from "@/components/admin-stats/ClickMap";
import { CLIENT_BLOCKS, pickBlocks } from "@/i18n/client-messages";
import { IntlClientProvider } from "@/i18n/IntlClientProvider";
import { privateMetadata } from "@/lib/seo/metadata";

// Page d'administration, derrière connexion : jamais indexée.
export const metadata = privateMetadata;

export default async function AdminClickMapPage() {
  // Textes de la page transmis au navigateur sur cette page seulement.
  const messages = pickBlocks(await getMessages(), [...CLIENT_BLOCKS, "adminStats"]);
  return (
    <IntlClientProvider locale={await getLocale()} messages={messages} timeZone={await getTimeZone()}>
      <ClickMap />
    </IntlClientProvider>
  );
}
