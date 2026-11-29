import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { LoginScreen } from "@/components/site/LoginScreen";
import { translatorFor } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo/metadata";

// Pas indexée : Google la montrait avec son ?next= à la place des fiches ; les liens restent suivis.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = await translatorFor(locale, "auth");
  return pageMetadata({ locale, page: { key: "login" }, title: t("title"), description: t("seoDescription"), noindex: true });
}

export default function LoginPage() {
  return <LoginScreen />;
}
