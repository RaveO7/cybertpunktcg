import { useEffect, useEffectEvent, useRef } from "react";
import { useTranslations } from "next-intl";
import { colorDotClass } from "@/components/card-color";
import { FaqList } from "@/components/FaqList";
import { RulesText } from "@/components/RulesText";
import { useFaceNote } from "@/components/decks/play/use-face-note";
import { useModal } from "@/components/use-modal";
import type { Locale } from "@/i18n/config";
import type { CardFace } from "@/lib/deck-play";
import type { DeckLine } from "@/lib/deck-rules";
import { cardFaq, gameFaqFor } from "@/lib/rules-faq/card-faq";

const iconButton =
  "grid h-11 w-11 shrink-0 place-items-center border border-line text-muted hover:border-cyan hover:text-foreground disabled:opacity-30 disabled:hover:border-line disabled:hover:text-muted";

/**
 * Fiche de jeu d'une carte de la table : grande image, effet dans la langue active, caractéristiques et FAQ
 * officielle ; flèches, boutons ou glissement pour la carte voisine de la grille.
 */
export function PlayCardDialog({
  line,
  face,
  language,
  hasPrev,
  hasNext,
  onStep,
  onClose,
}: {
  line: DeckLine;
  face: CardFace;
  language: Locale;
  hasPrev: boolean;
  hasNext: boolean;
  onStep: (offset: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  const note = useFaceNote()(face);
  const { card, quantity } = line;
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  useModal(overlayRef, { onClose, initialFocus: closeRef });
  // FAQ lue d'après le texte anglais : celui d'une impression traduite n'a pas les mots-clés d'origine.
  const own = cardFaq(card.slug);
  const general = gameFaqFor(card.rulesText);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "ArrowLeft" && hasPrev) onStep(-1);
    else if (event.key === "ArrowRight" && hasNext) onStep(1);
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function onTouchStart(event: React.TouchEvent) {
    const touch = event.touches[0];
    // Les bords de l'écran restent au geste « retour » du système.
    swipeStart.current =
      event.touches.length === 1 && touch.clientX >= 24 && touch.clientX <= window.innerWidth - 24 ? { x: touch.clientX, y: touch.clientY } : null;
  }

  function onTouchEnd(event: React.TouchEvent) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    // Même seuil que les onglets de l'éditeur de deck : un vrai geste horizontal, pas un défilement.
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0 && hasNext) onStep(1);
    else if (dx > 0 && hasPrev) onStep(-1);
  }

  const stats = [
    { label: t("filters.cost"), value: card.cost },
    { label: t("filters.power"), value: card.power },
    { label: t("filters.ram"), value: card.ram },
  ].filter((stat) => stat.value != null);
  const chip = "inline-flex h-7 items-center border border-line px-2";

  return (
    <div ref={overlayRef} className="fixed inset-x-0 top-0 bottom-[var(--app-bottom-nav)] z-50 bg-black/85 sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="play-card-title"
        className="px-safe pt-safe mx-auto flex h-full w-full flex-col bg-panel sm:max-w-5xl sm:border sm:border-line sm:shadow-[0_30px_90px_rgba(0,0,0,0.6)]"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center gap-2 border-b border-line px-4 py-2 sm:px-6 sm:py-3">
          <h2 id="play-card-title" className="min-w-0 flex-1 truncate text-lg font-bold text-yellow sm:text-2xl">
            {face.name}
          </h2>
          <button ref={closeRef} type="button" onClick={onClose} className={iconButton} aria-label={t("decks.close")}>
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="m4 4 8 8M12 4l-8 8" />
            </svg>
          </button>
        </header>

        {/* Nouvelle carte : le contenu repart du haut. */}
        <div
          key={card.id}
          className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto overscroll-contain p-4 sm:p-6 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] md:gap-6"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {face.imagePath ? (
            // Image d'origine (pas la miniature) : le texte de la carte doit rester lisible.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              // Nouvel élément à chaque carte : le navigateur garderait sinon l'image précédente pendant le chargement.
              key={face.imagePath}
              src={face.imagePath}
              alt={face.name}
              // Format de carte réservé avant le chargement ; téléphone : la carte entière et le début de l'effet tiennent dans l'écran.
              className="mx-auto aspect-[63/88] h-[55dvh] w-auto max-w-full rounded-xl bg-black object-contain md:h-auto md:w-full"
            />
          ) : (
            <span className="mx-auto grid aspect-[63/88] w-full max-w-[22rem] place-items-center rounded-xl bg-black text-sm text-muted">{face.name}</span>
          )}

          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {card.cardType ? <span className={chip}>{card.cardType}</span> : null}
              {card.color ? (
                <span className={`${chip} gap-1.5`}>
                  <span className={`h-2 w-2 rounded-full ${colorDotClass(card.color)}`} aria-hidden="true" />
                  {card.color}
                </span>
              ) : null}
              <span className={`${chip} border-yellow/60 font-mono font-bold text-yellow tabular-nums`}>{t("decks.play.copies", { n: quantity })}</span>
            </div>
            {stats.length > 0 ? (
              <dl className="grid grid-cols-3 gap-2">
                {stats.map((stat) => (
                  <div key={stat.label} className="border border-line px-3 py-2">
                    <dt className="hud-label">{stat.label}</dt>
                    <dd className="mt-1 font-mono text-xl text-cyan tabular-nums">{stat.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {face.rulesText ? (
              <div lang={face.source === "english" ? "en" : language}>
                <RulesText label={note ?? t("modal.rulesText")} text={face.rulesText} />
              </div>
            ) : null}
            {[...card.keywords, ...card.tags].length > 0 ? (
              <ul className="flex flex-wrap gap-1.5" aria-label={t("decks.play.keywords")}>
                {[...card.keywords, ...card.tags].map((entry) => (
                  <li key={entry} className="inline-flex h-6 items-center border border-line px-2 font-mono text-[11px] tracking-[0.04em] text-muted uppercase">
                    {entry}
                  </li>
                ))}
              </ul>
            ) : null}
            {own.length > 0 || general.length > 0 ? (
              <section className="flex flex-col gap-3" aria-labelledby="play-card-faq">
                <h3 id="play-card-faq" className="hud-label">
                  {t("decks.play.faq")}
                </h3>
                <p className="text-xs text-muted">{t("decks.play.faqEnglish")}</p>
                {own.length > 0 ? <FaqList entries={own} /> : null}
                {general.length > 0 ? (
                  <>
                    <h4 className="hud-label mt-2">{t("decks.play.faqKeywords")}</h4>
                    <FaqList entries={general} />
                  </>
                ) : null}
              </section>
            ) : null}
          </div>
        </div>

        <nav aria-label={t("decks.play.navigation")} className="flex items-center justify-between gap-3 border-t border-line px-4 py-2 sm:px-6 sm:py-3">
          <button type="button" className={iconButton} disabled={!hasPrev} onClick={() => onStep(-1)} aria-label={t("decks.previousCard")}>
            ‹
          </button>
          <button type="button" className={iconButton} disabled={!hasNext} onClick={() => onStep(1)} aria-label={t("decks.nextCard")}>
            ›
          </button>
        </nav>
      </div>
    </div>
  );
}
