import type { ComponentProps } from "react";
import { CardModal } from "@/components/CardModal";

/** Fiche carte de l'évaluation, chargée à part : module distinct pour la raison donnée dans InvestmentCardModal. */
export function EvaluationCardModal(props: ComponentProps<typeof CardModal>) {
  return <CardModal {...props} />;
}
