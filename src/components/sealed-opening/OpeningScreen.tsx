"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { CardsExplorer, type OpeningSelection } from "@/components/CardsExplorer";
import { useCollection } from "@/components/CollectionProvider";
import { FinishOpeningDialog } from "@/components/sealed-opening/FinishOpeningDialog";
import { useSealedOpenings } from "@/components/sealed-opening/use-sealed-openings";
import { Link, useRouter } from "@/i18n/navigation";
import { printingTitle } from "@/lib/cards/printings";
import { openingCatalog } from "@/lib/sealed-opening/product-contents";

/**
 * Page d'ouverture d'un exemplaire d'une ligne de collection : l'explorateur de la page Cartes en mode
 * ajout, réduit aux cartes du produit ; « Valider l'ouverture » demande la date puis enregistre et revient
 * à la fiche du produit.
 */
export function OpeningScreen({ lineId }: { lineId: string }) {
  const t = useTranslations("sealed");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const { ready, catalog, items } = useCollection();
  const { open } = useSealedOpenings();
  const [selection, setSelection] = useState<OpeningSelection | null>(null);
  // Ouverture enregistrée : la ligne peut avoir disparu de la collection pendant le retour à la fiche.
  const [done, setDone] = useState(false);

  const line = items.find((item) => item.id === lineId);
  // Catalogue réduit, d'identité stable : l'explorateur mémorise sa grille et ses filtres sur lui.
  const scoped = useMemo(() => {
    const productId = items.find((item) => item.id === lineId)?.printingId;
    return catalog && productId ? openingCatalog(catalog, productId) : null;
  }, [catalog, items, lineId]);

  if (done) return <p className="p-6 text-sm text-muted">{t("opened")}</p>;
  if (!ready || !catalog) return <p className="p-6 text-sm text-muted">{tCommon("loading")}</p>;
  if (!line || !scoped) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-start gap-4 p-6">
        <p className="text-sm text-muted">{t("lineGone")}</p>
        <Link href="/cards" className="text-sm text-cyan underline underline-offset-4">
          {t("backToCards")}
        </Link>
      </div>
    );
  }

  const product = catalog.printings.find((printing) => printing.id === line.printingId);
  const productName = product
    ? printingTitle(catalog.cards.find((card) => card.id === product.cardId), product)
    : line.printingId;
  const backHref = { pathname: "/cards" as const, query: { printing: line.printingId } };
  const copies = selection ? Object.values(selection.cards).reduce((sum, quantity) => sum + quantity, 0) : 0;

  async function finish(input: { openedAt: string; addToCollection: boolean }) {
    if (!selection || !line) return;
    const contents = Object.entries(selection.cards).map(([printingId, quantity]) => ({
      printingId,
      conditionCode: selection.conditionCode,
      quantity,
    }));
    await open({ collectionItemId: line.id, contents, ...input });
    setDone(true);
    router.push(backHref);
  }

  return (
    <>
      <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 pt-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-foreground sm:text-2xl">{t("titleOpen", { name: productName })}</h1>
          <p className="mt-1 text-sm text-muted">{t("pageHint")}</p>
        </div>
        <Link href={backHref} className="h-10 shrink-0 border border-line px-3 text-sm leading-10 hover:border-cyan">
          {t("backToProduct")}
        </Link>
      </div>
      <CardsExplorer catalog={scoped} items={items} syncBrowseSelection={false} opening={{ onFinish: setSelection }} />
      {selection ? (
        <FinishOpeningDialog
          productName={productName}
          copies={copies}
          minDate={line.purchasedAt}
          onSubmit={finish}
          onClose={() => setSelection(null)}
        />
      ) : null}
    </>
  );
}
