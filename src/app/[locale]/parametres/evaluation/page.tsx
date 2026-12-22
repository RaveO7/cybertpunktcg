import { getLocale, getMessages, getTimeZone } from "next-intl/server";
import { EvaluationScreen } from "@/components/evaluation/EvaluationScreen";
import { IntlClientProvider } from "@/i18n/IntlClientProvider";
import { CLIENT_BLOCKS, pickBlocks } from "@/i18n/client-messages";
import { privateMetadata } from "@/lib/seo/metadata";

// Page privée, derrière connexion : jamais indexée.
export const metadata = privateMetadata;

export default async function EvaluationPage() {
  const messages = pickBlocks(await getMessages(), [...CLIENT_BLOCKS, "evaluation"]);
  return (
    <IntlClientProvider locale={await getLocale()} messages={messages} timeZone={await getTimeZone()}>
      <EvaluationScreen />
    </IntlClientProvider>
  );
}
