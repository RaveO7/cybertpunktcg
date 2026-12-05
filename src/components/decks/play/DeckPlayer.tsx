import { useEffect, useEffectEvent, useRef, useState } from "react";
import { preload } from "react-dom";
import { useTranslations } from "next-intl";
import { RulesText } from "@/components/RulesText";
import { usePreferences } from "@/components/PreferencesProvider";
import { PlayLanguagePanel } from "@/components/decks/play/PlayLanguagePanel";
import { useModal } from "@/components/use-modal";
import { language as languageInfo, type Locale } from "@/i18n/config";
import { useNumberFormat } from "@/i18n/number-format";
import { useCardTranslations } from "@/lib/client/use-card-translations";
import { cardFace } from "@/lib/deck-play";
import type { DeckLine } from "@/lib/deck-rules";
import type { PrintingDTO } from "@/lib/types";

const iconButton =
  "grid h-11 w-11 shrink-0 place-items-center border border-line text-muted hover:border-cyan hover:text-foreground disabled:opacity-30 disabled:hover:border-line disabled:hover:text-muted";

/**
 * Mode Play d'un deck : une carte à la fois en grand avec son effet, flèches / clavier / glissement pour
 * passer à la voisine, bascule entre les deux langues de la paire choisie par le joueur.
 */
export function DeckPlayer({
  lines,
  printingsByCard,
  onClose,
}: {
  lines: DeckLine[];
  printingsByCard: Map<string, PrintingDTO[]>;
  onClose: () => void;
}) {
  const t = useTranslations();
  const fmt = useNumberFormat();
  const { prefs, setPrefs } = usePreferences();
  const pair = prefs.playLanguages;
  const [side, setSide] = useState<0 | 1>(0);
  const [position, setPosition] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const language = pair[side];
  const translations = useCardTranslations(language);
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  useModal(overlayRef, { onClose, initialFocus: closeRef });

  const { card, quantity } = lines[position];
  const faceOf = (line: DeckLine, shown: Locale) => cardFace(line.card, printingsByCard.get(line.card.id) ?? [], shown, translations);
  const face = faceOf(lines[position], language);
  const last = lines.length - 1;
  // Images des cartes voisines et de l'autre langue demandées d'avance : passage d'une carte à l'autre sans attente.
  const upcoming = [lines[position - 1], lines[position + 1]].flatMap((line) => (line ? [faceOf(line, language).imagePath] : []));
  for (const src of [...upcoming, faceOf(lines[position], pair[side === 0 ? 1 : 0]).imagePath]) if (src) preload(src, { as: "image" });
  const go = (offset: number) => setPosition((current) => Math.min(last, Math.max(0, current + offset)));
  const toggle = () => setSide((current) => (current === 0 ? 1 : 0));

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target;
    if (target instanceof Element && target.closest("select, input, textarea")) return;
    if (event.key === "ArrowLeft") go(-1);
    else if (event.key === "ArrowRight") go(1);
    else if (event.key.toLowerCase() === "l" && !event.ctrlKey && !event.metaKey && !event.altKey) toggle();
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
    go(dx < 0 ? 1 : -1);
  }

  const stats = [
    { label: t("filters.cost"), value: card.cost },
    { label: t("filters.power"), value: card.power },
    { label: t("filters.ram"), value: card.ram },
  ].filter((stat) => stat.value != null);
  const other = pair[side === 0 ? 1 : 0];

  return (
    <div ref={overlayRef} className="fixed inset-x-0 top-0 bottom-[var(--app-bottom-nav)] z-50 bg-black/90 sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="deck-play-title"
        className="px-safe pt-safe mx-auto flex h-full w-full flex-col bg-panel sm:max-w-5xl sm:border sm:border-line sm:shadow-[0_30px_90px_rgba(0,0,0,0.6)]"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center gap-2 border-b border-line px-4 py-2 sm:px-6 sm:py-3">
          <div className="min-w-0 flex-1">
            <p className="hud-label">{t("decks.play.title")}</p>
            <h2 id="deck-play-title" className="truncate text-lg font-bold text-yellow sm:text-2xl">
              {face.name}
            </h2>
          </div>
          <button
            type="button"
            className="inline-flex h-11 shrink-0 items-center gap-1 border border-cyan/60 px-3 font-mono text-sm uppercase hover:border-cyan"
            onClick={toggle}
            aria-label={t("decks.play.toggle", { language: languageInfo(other).label })}
            title={t("decks.play.toggleHint")}
          >
            <span className="text-cyan">{language}</span>
            <span aria-hidden="true" className="text-muted">
              ⇄ {other}
            </span>
          </button>
          <button
            type="button"
            className={iconButton}
            aria-expanded={settingsOpen}
            aria-label={t("decks.play.languages")}
            onClick={() => setSettingsOpen((open) => !open)}
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="8" cy="8" r="6" />
              <path d="M2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12" />
            </svg>
          </button>
          <button ref={closeRef} type="button" onClick={onClose} className={iconButton} aria-label={t("decks.close")}>
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="m4 4 8 8M12 4l-8 8" />
            </svg>
          </button>
        </header>

        {settingsOpen ? <PlayLanguagePanel pair={pair} onChange={(next) => setPrefs({ playLanguages: next })} /> : null}

        <div
          className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto overscroll-contain p-4 sm:p-6 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] md:gap-6"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          <div className="relative mx-auto w-full max-w-[22rem]">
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
              <span className="grid aspect-[63/88] w-full place-items-center rounded-xl bg-black text-sm text-muted">{face.name}</span>
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {card.cardType ? <span className="inline-flex h-7 items-center border border-line px-2">{card.cardType}</span> : null}
              <span className="inline-flex h-7 items-center border border-yellow/60 px-2 font-mono font-bold text-yellow tabular-nums">
                {t("decks.play.copies", { n: quantity })}
              </span>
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
                <RulesText label={t("modal.rulesText")} text={face.rulesText} />
              </div>
            ) : null}
            {face.source !== "official" ? (
              <p className="text-xs text-muted">{face.source === "site" ? t("decks.play.siteTranslation") : t("decks.play.englishText")}</p>
            ) : null}
          </div>
        </div>

        <nav aria-label={t("decks.play.navigation")} className="flex items-center justify-between gap-3 border-t border-line px-4 py-2 sm:px-6 sm:py-3">
          <button type="button" className={iconButton} disabled={position === 0} onClick={() => go(-1)} aria-label={t("decks.previousCard")}>
            ‹
          </button>
          <span className="font-mono text-sm text-muted tabular-nums" aria-live="polite">
            {fmt.int(position + 1)} / {fmt.int(lines.length)}
          </span>
          <button type="button" className={iconButton} disabled={position === last} onClick={() => go(1)} aria-label={t("decks.nextCard")}>
            ›
          </button>
        </nav>
      </div>
    </div>
  );
}
