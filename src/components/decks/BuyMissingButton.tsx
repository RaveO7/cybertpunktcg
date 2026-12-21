"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { BuyActionButton, BuyLink } from "@/components/BuyButton";
import { copyText } from "@/components/decks/ui";
import { useDisplayCurrency } from "@/components/pricing/use-display-currency";
import { cardnexusOrder } from "@/lib/deck-cardnexus";
import type { ShortfallLine } from "@/lib/deck-rules";
import { buyTrackingAttributes } from "@/lib/client/outbound-click";
import { CARDNEXUS_CART_WIZARD_URL, cardnexusCart, tcgplayerMassEntry } from "@/lib/marketplace-links";
import type { PrintingDTO } from "@/lib/types";

// Messages sous la rangée de boutons, pas entre deux boutons.
const noteClass = "order-last basis-full text-xs";

/**
 * « Acheter les cartes manquantes » : en dollars, le panier TCGplayer (Mass Entry) s'ouvre avec la liste. Sinon, avec l'identifiant partenaire, le Cart Wizard CardNexus s'ouvre avec la liste
 * sélectionnée. Sans lui, aucun lien ne pré-remplit le panier : la liste est copiée pour être collée dans le Cart Wizard.
 */
export function BuyMissingButton({ lines, printingsByCard }: { lines: ShortfallLine[]; printingsByCard: Map<string, PrintingDTO[]> }) {
  const t = useTranslations("decks");
  const [copied, setCopied] = useState<boolean | null>(null);
  const { currency } = useDisplayCurrency();
  const order = cardnexusOrder(lines, printingsByCard);

  if (currency === "USD") {
    const tcgplayer = tcgplayerMassEntry(order.text);
    return (
      <BuyLink href={tcgplayer.href} sponsored={tcgplayer.sponsored}>
        {t("buyMissing")}
      </BuyLink>
    );
  }

  const cart = cardnexusCart(order.items);

  if (cart) {
    return (
      <>
        <BuyLink href={cart.href} sponsored {...buyTrackingAttributes("deck")}>
          {t("buyMissing")}
        </BuyLink>
        {cart.excludedCopies > 0 ? <span className={`${noteClass} text-muted`}>{t("buyExcluded", { n: cart.excludedCopies })}</span> : null}
      </>
    );
  }

  function openCartWizard() {
    // Ouverture dans le geste de l'utilisateur, avant l'attente de la copie : sinon les bloqueurs de fenêtres la refusent.
    window.open(CARDNEXUS_CART_WIZARD_URL, "_blank", "noopener,noreferrer");
    void copyText(order.text).then(setCopied);
  }
  return (
    <>
      <BuyActionButton onClick={openCartWizard} {...buyTrackingAttributes("deck")}>
        {t("buyMissing")}
      </BuyActionButton>
      {copied != null ? (
        <span role="status" className={`${noteClass} ${copied ? "text-gain" : "text-danger"}`}>
          {copied ? t("buyListCopied") : t("buyCopyFailed")}
        </span>
      ) : null}
    </>
  );
}
