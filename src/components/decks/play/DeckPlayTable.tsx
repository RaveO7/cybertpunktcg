import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { RulesText } from "@/components/RulesText";
import { usePreferences } from "@/components/PreferencesProvider";
import { isModalOpen } from "@/components/use-modal";
import { PlayCardDialog } from "@/components/decks/play/PlayCardDialog";
import { PlayLanguagePanel } from "@/components/decks/play/PlayLanguagePanel";
import { useFaceNote } from "@/components/decks/play/use-face-note";
import { buttonClass } from "@/components/decks/ui";
import { language as languageInfo } from "@/i18n/config";
import { useCardTranslations } from "@/lib/client/use-card-translations";
import { cardFace, playSections } from "@/lib/deck-play";
import type { DeckLine } from "@/lib/deck-rules";
import type { PrintingDTO } from "@/lib/types";

/**
 * Table de jeu : toutes les cartes du deck en grandes images par type, l'effet lisible ; la bascule change
 * la langue de toute la grille ; un clic ouvre la fiche de jeu de la carte.
 */
export function DeckPlayTable({
  name,
  lines,
  printingsByCard,
  onQuit,
}: {
  name: string;
  lines: DeckLine[];
  printingsByCard: Map<string, PrintingDTO[]>;
  onQuit: () => void;
}) {
  const t = useTranslations();
  const note = useFaceNote();
  const { prefs, setPrefs } = usePreferences();
  const pair = prefs.playLanguages;
  const [side, setSide] = useState<0 | 1>(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const language = pair[side];
  const other = pair[side === 0 ? 1 : 0];
  const translations = useCardTranslations(language);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggle = () => setSide((current) => (current === 0 ? 1 : 0));
  const faces = lines.map((line) => cardFace(line.card, printingsByCard.get(line.card.id) ?? [], language, translations));
  const position = new Map(lines.map((line, index) => [line.card.id, index]));

  // Ouverture : la table remplace la page, on la montre depuis son début.
  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: "start" });
  }, []);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target;
    if (target instanceof Element && target.closest("select, input, textarea")) return;
    // Échap quitte le mode Play ; fiche de carte ouverte, useModal l'a déjà consommé pour la fermer seule.
    if (event.key === "Escape") {
      if (!event.defaultPrevented && !isModalOpen()) onQuit();
      return;
    }
    if (event.key.toLowerCase() === "l" && !event.ctrlKey && !event.metaKey && !event.altKey) toggle();
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const sectionTitle = (key: string) => (key === "Legend" ? t("decks.legends") : key === "other" ? t("decks.otherCards") : key);

  return (
    <div ref={rootRef} className="mx-auto flex w-full min-w-0 max-w-[1600px] flex-col gap-6 px-3 pt-3 pb-8 sm:px-5" data-hides-page-header="">
      <header className="sticky top-0 z-20 -mx-3 flex flex-wrap items-center gap-2 border-b border-line bg-background/95 px-3 py-2 backdrop-blur sm:-mx-5 sm:px-5">
        {/* Téléphone : le nom du deck sur sa ligne, les boutons dessous. */}
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          <p className="hud-label">{t("decks.play.title")}</p>
          <h1 className="truncate text-lg text-yellow sm:text-2xl">{name}</h1>
        </div>
        <button
          type="button"
          className="inline-flex h-10 shrink-0 items-center gap-1 border border-cyan/60 px-3 font-mono text-sm uppercase hover:border-cyan"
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
          className={`${buttonClass} w-10 px-0`}
          aria-expanded={settingsOpen}
          aria-label={t("decks.play.languages")}
          onClick={() => setSettingsOpen((open) => !open)}
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="8" cy="8" r="6" />
            <path d="M2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12" />
          </svg>
        </button>
        <button type="button" className={buttonClass} onClick={onQuit}>
          {t("decks.play.quit")}
        </button>
        {settingsOpen ? (
          <div className="w-full">
            <PlayLanguagePanel pair={pair} onChange={(next) => setPrefs({ playLanguages: next })} />
          </div>
        ) : null}
      </header>

      {playSections(lines).map((section) => (
        <section key={section.key} aria-labelledby={`play-${section.key}`}>
          <h2 id={`play-${section.key}`} className="mb-3 flex items-baseline gap-2 border-b border-line pb-2 text-lg text-cyan">
            {sectionTitle(section.key)}
            <span className="font-mono text-sm text-muted tabular-nums">{section.lines.reduce((sum, line) => sum + line.quantity, 0)}</span>
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {section.lines.map((line) => {
              const index = position.get(line.card.id) ?? 0;
              const face = faces[index];
              // Image dans une autre langue que le texte : l'effet est écrit dessous.
              const written = !face.imageInLanguage && face.rulesText ? (note(face) ?? t("modal.rulesText")) : null;
              return (
                <li key={line.card.id} className="flex min-w-0 flex-col gap-2">
                  <button
                    type="button"
                    data-card-id={line.card.id}
                    className="group relative block w-full text-left focus-visible:outline-2 focus-visible:outline-cyan" onClick={() => setSelected(index)}>
                    {face.imagePath ? (
                      <CardImage
                        key={face.imagePath}
                        src={face.imagePath}
                        alt={face.name}
                        loading="lazy"
                        sizes="(min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                        className="aspect-[63/88] w-full rounded-lg bg-black object-contain ring-1 ring-line transition group-hover:ring-2 group-hover:ring-cyan"
                      />
                    ) : (
                      <span className="grid aspect-[63/88] w-full place-items-center rounded-lg border border-dashed border-line p-2 text-center text-sm text-muted">
                        {face.name}
                      </span>
                    )}
                    {line.quantity > 1 ? (
                      <span className="absolute top-2 right-2 rounded-md border border-yellow/60 bg-black/85 px-1.5 py-0.5 font-mono text-sm font-bold text-yellow tabular-nums">
                        {t("decks.play.copies", { n: line.quantity })}
                      </span>
                    ) : null}
                  </button>
                  {written ? (
                    <div lang={face.source === "english" ? "en" : language}>
                      <RulesText label={written} text={face.rulesText} compact />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {selected !== null ? (
        <PlayCardDialog
          line={lines[selected]}
          face={faces[selected]}
          language={language}
          hasPrev={selected > 0}
          hasNext={selected < lines.length - 1}
          onStep={(offset) => setSelected(Math.min(lines.length - 1, Math.max(0, selected + offset)))}
          onClose={() => {
            const id = lines[selected].card.id;
            setSelected(null);
            // Après la fermeture (useModal rend le focus à la carte ouverte en premier) : la carte affichée en dernier.
            requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>(`[data-card-id="${id}"]`)?.focus());
          }}
        />
      ) : null}
    </div>
  );
}
