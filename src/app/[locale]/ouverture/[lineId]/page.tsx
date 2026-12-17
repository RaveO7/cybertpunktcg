import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { OpeningScreen } from "@/components/sealed-opening/OpeningScreen";
import { privateMetadata } from "@/lib/seo/metadata";

// Page privée, derrière connexion : jamais indexée.
export const metadata = privateMetadata;

type PageProps = { params: Promise<{ lineId: string }> };

/** Ouverture d'un exemplaire d'une ligne de collection (produit scellé) : cartes obtenues en mode ajout. */
export default async function OpeningPage({ params }: PageProps) {
  const { lineId } = await params;
  const t = await getTranslations();
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted">{t("cards.loading")}</p>}>
      <OpeningScreen lineId={lineId} />
    </Suspense>
  );
}
