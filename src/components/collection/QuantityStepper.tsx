import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

/**
 * Quantité d'une ligne de collection : −, saisie, +. La valeur choisie s'affiche tout de suite et part en un seul
 * envoi une fois les clics terminés (350 ms) ; 0 part aussitôt (le provider retire la ligne).
 */
export function QuantityStepper({
  quantity,
  onCommit,
  className,
  buttonClassName,
  label,
}: {
  /** Quantité de la collection (celle du serveur ou de la file hors ligne). */
  quantity: number;
  onCommit: (next: number) => void;
  className: string;
  buttonClassName: string;
  /** Libellé d'accessibilité du champ (nom de la carte, achat…). */
  label: string;
}) {
  const t = useTranslations();
  // Quantité choisie pas encore envoyée. null = on affiche la valeur de la collection.
  const [pendingQty, setPendingQty] = useState<number | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const pendingRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCommitRef = useRef(onCommit);
  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);
  const shown = pendingQty ?? quantity;

  function flush() {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    const value = pendingRef.current;
    if (value == null) return;
    pendingRef.current = null;
    setPendingQty(null);
    onCommitRef.current(value);
  }

  function setQuantity(next: number) {
    const bounded = Math.min(999, Math.max(0, next));
    pendingRef.current = bounded;
    setPendingQty(bounded);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (bounded <= 0) flush();
    else timerRef.current = setTimeout(flush, 350);
  }

  // Fermer la fenêtre ou quitter la page pendant le délai ne doit pas perdre la dernière quantité.
  useEffect(() => () => flush(), []);

  return (
    <div className={className}>
      <button type="button" className={buttonClassName} aria-label={t("modal.decreaseQty")} onClick={() => setQuantity(shown - 1)}>
        −
      </button>
      <input
        aria-label={label}
        inputMode="numeric"
        className="min-w-0 flex-1 bg-transparent text-center font-mono text-sm outline-none"
        value={draft ?? String(shown)}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        onBlur={() => {
          if (draft == null) return;
          setDraft(null);
          const next = Number(draft);
          if (draft.trim() !== "" && Number.isInteger(next) && next !== shown) setQuantity(next);
        }}
      />
      <button type="button" className={buttonClassName} aria-label={t("modal.increaseQty")} onClick={() => setQuantity(shown + 1)}>
        +
      </button>
    </div>
  );
}
