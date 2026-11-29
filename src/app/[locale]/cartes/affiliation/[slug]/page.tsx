import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { CardHubPage, hubMetadata, hubStaticParams } from "@/components/public-site/card-hub-pages";

type PageProps = { params: Promise<{ slug: string }> };

// Prérendues au build, régénérées au plus toutes les heures (comme les fiches).
export const revalidate = 3600;
export const dynamicParams = true;

export function generateStaticParams() {
  return hubStaticParams("affiliation");
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  return hubMetadata(await getLocale(), "affiliation", (await params).slug);
}

export default async function CardAffiliationPage({ params }: PageProps) {
  return <CardHubPage locale={await getLocale()} kind="affiliation" slug={(await params).slug} />;
}
