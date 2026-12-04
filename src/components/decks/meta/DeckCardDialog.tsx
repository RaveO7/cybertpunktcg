import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { colorDotClass } from "@/components/card-color";
import { RulesTextBody } from "@/components/RulesText";
import { useModal } from "@/components/use-modal";
import { Link } from "@/i18n/navigation";
import type { DeckCardLine } from "@/lib/meta-decks/read";

const navButton =
  "grid h-10 w-10 place-items-center border border-line text-muted transition hover:border-cyan hover:text-foreground disabled:opacity-30 disabled:hover:border-line disabled:hover:text-muted";

/**
 * Fiche d'une carte d'un deck : grand visuel, caractéristiques et texte de règles. Flèches (boutons ou
 * clavier) pour passer à la carte voisine du deck.
 */
export function DeckCardDialog({
  entries,
  index,
  onNavigate,
  onClose,
}: {
  entries: { line: DeckCardLine; typeLabel: string }[];
  index: number;
  onNavigate: (index: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  const titleId = useId();
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useModal(overlayRef, { onClose, initialFocus: closeRef });
  const { line, typeLabel } = entries[index];
  const hasPrev = index > 0;
  const hasNext = index < entries.length - 1;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowLeft" && hasPrev) onNavigate(index - 1);
      else if (event.key === "ArrowRight" && hasNext) onNavigate(index + 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNavigate, index, hasPrev, hasNext]);

  const stats = [
    { label: t("filters.cost"), value: line.cost },
    { label: t("filters.power"), value: line.power },
    { label: t("filters.ram"), value: line.ram },
  ].filter((stat) => stat.value != null);

  return createPortal(
    // Conteneur flex de hauteur fixe : la fiche (max-h-full) défile en elle-même sur petit écran.
    <div ref={overlayRef} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-2 sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-full w-full max-w-4xl flex-col overflow-y-auto overscroll-contain border border-line bg-panel shadow-[0_30px_90px_rgba(0,0,0,0.6)] sm:flex-row sm:overflow-hidden"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-center bg-black/50 p-4 sm:w-[46%] sm:p-6">
          {line.imagePath ? (
            <CardImage
              key={line.cardId}
              src={line.imagePath}
              alt={line.name}
              sizes="(min-width: 640px) 400px, 75vw"
              className="aspect-[63/88] w-full max-w-[18rem] rounded-xl bg-black object-contain shadow-[0_20px_60px_rgba(0,0,0,0.7)] sm:max-w-none"
            />
          ) : (
            <span className="grid aspect-[63/88] w-full max-w-[18rem] place-items-center rounded-xl border border-dashed border-line text-sm text-muted">
              {line.name}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-4 p-5 sm:overflow-y-auto sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted">
                <span className={`h-2 w-2 rounded-full ${colorDotClass(line.color)}`} aria-hidden="true" />
                {typeLabel}
              </p>
              <h2 id={titleId} className="mt-1 text-xl font-bold text-yellow sm:text-2xl">
                {line.name}
              </h2>
              <p className="mt-1 text-sm text-cyan">{t("decks.meta.inDeck", { n: line.quantity })}</p>
            </div>
            <button ref={closeRef} type="button" onClick={onClose} className={navButton} aria-label={t("decks.close")}>
              <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="m4 4 8 8M12 4l-8 8" />
              </svg>
            </button>
          </div>

          {stats.length > 0 ? (
            <dl className="flex flex-wrap gap-2">
              {stats.map((stat) => (
                <div key={stat.label} className="flex items-baseline gap-1.5 border border-line bg-black/30 px-3 py-1.5">
                  <dt className="text-[11px] uppercase tracking-wide text-muted">{stat.label}</dt>
                  <dd className="font-mono text-base font-bold text-foreground tabular-nums">{stat.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          {line.rulesText ? (
            <RulesTextBody text={line.rulesText} className="space-y-1.5 text-sm leading-relaxed text-foreground/90" />
          ) : (
            <p className="text-sm text-muted">{t("decks.meta.noRulesText")}</p>
          )}

          <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line/60 pt-4">
            <div className="flex items-center gap-2">
              <button type="button" className={navButton} disabled={!hasPrev} onClick={() => onNavigate(index - 1)} aria-label={t("decks.previousCard")}>
                <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M10 3 5 8l5 5" />
                </svg>
              </button>
              <span className="font-mono text-xs text-muted tabular-nums">
                {index + 1} / {entries.length}
              </span>
              <button type="button" className={navButton} disabled={!hasNext} onClick={() => onNavigate(index + 1)} aria-label={t("decks.nextCard")}>
                <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="m6 3 5 5-5 5" />
                </svg>
              </button>
            </div>
            <Link href={{ pathname: "/cartes/[slug]", params: { slug: line.slug } }} className="text-sm font-semibold text-cyan hover:underline">
              {t("decks.meta.cardPage")} →
            </Link>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
