import { useState } from "react";
import { useTranslations } from "next-intl";
import { QuantityStepper } from "@/components/collection/QuantityStepper";

/**
 * Quantité d'un achat modifiable dans le détail : − / saisie / +. Les clics ne remontent pas jusqu'à la ligne
 * (qui sélectionnerait). 0 retire l'achat de la collection.
 */
export function LineQuantity({
  quantity,
  label,
  onChange,
}: {
  quantity: number;
  /** Libellé d'accessibilité du champ : « Quantité — nom de la carte ». */
  label: string;
  onChange: (next: number) => Promise<void>;
}) {
  const tErrors = useTranslations("errors.request");
  const [error, setError] = useState<string | null>(null);
  return (
    <div onClick={(event) => event.stopPropagation()} className="w-28 max-w-full cursor-default font-sans">
      <QuantityStepper
        quantity={quantity}
        label={label}
        // En cas d'échec, le provider restaure la ligne (la quantité revient à celle du serveur) et le message s'affiche.
        onCommit={(next) => {
          setError(null);
          onChange(next).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : tErrors("saveFailed")));
        }}
        className="inline-flex h-8 w-full items-stretch border border-line-field bg-background focus-within:border-cyan focus-within:ring-1 focus-within:ring-cyan"
        buttonClassName="w-8 shrink-0 text-muted transition hover:bg-panel-2 hover:text-cyan focus-visible:bg-panel-2 focus-visible:text-cyan focus-visible:outline-none"
      />
      {error ? (
        <p role="alert" className="mt-1 whitespace-normal text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
