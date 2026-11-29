import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { CardHubPage, hubMetadata, hubStaticParams } from "@/components/public-site/card-hub-pages";

type PageProps = { params: Promise<{ slug: string }> };

// Prérendues au build, régénérées au plus toutes les heures (comme les fiches).
export const revalidate = 3600;
export const dynamicParams = true;

export function generateStaticParams() {
  return hubStaticParams("color");
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  return hubMetadata(await getLocale(), "color", (await params).slug);
}

export default async function CardColorPage({ params }: PageProps) {
  return <CardHubPage locale={await getLocale()} kind="color" slug={(await params).slug} />;
}
