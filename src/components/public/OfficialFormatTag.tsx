// Format d'un tournoi officiel (Construit, Scellé, Format libre) avec ses règles en bulle au survol.
// `focusable` : dans la fenêtre du tournoi, la bulle s'ouvre aussi au focus (toucher sur mobile).
// Sur la carte de l'annuaire (un bouton), pas de focus imbriqué : survol seulement.
// La bulle est en position fixe dans <body> : elle passe au-dessus de tout sans agrandir la zone
// qui défile (fenêtre du tournoi), sous l'étiquette ou au-dessus s'il n'y a pas la place.

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import type { OfficialFormat } from "@/lib/official-events/mapping";

/** Largeur de la bulle (w-64) et marges au bord de l'écran, en px. */
const TIP_WIDTH = 256;
const MARGIN = 8;
/** Hauteur réservée pour décider dessous / dessus (texte de 3 à 5 lignes). */
const TIP_ROOM = 130;

type Position = { left: number; top: number } | { left: number; bottom: number };

function positionFor(anchor: DOMRect): Position {
  const left = Math.max(MARGIN, Math.min(anchor.left, window.innerWidth - Math.min(TIP_WIDTH, window.innerWidth - 2 * MARGIN) - MARGIN));
  return window.innerHeight - anchor.bottom >= TIP_ROOM
    ? { left, top: anchor.bottom + 4 }
    : { left, bottom: window.innerHeight - anchor.top + 4 };
}

export function OfficialFormatTag({ format, focusable }: { format: OfficialFormat; focusable: boolean }) {
  const t = useTranslations("publicTournaments");
  const tipId = useId();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const open = position !== null;
  const show = (event: React.SyntheticEvent<HTMLElement>) => setPosition(positionFor(event.currentTarget.getBoundingClientRect()));
  const hide = () => setPosition(null);

  // Bulle fixe : elle suit l'étiquette quand la page ou la fenêtre défile (le toucher sur mobile
  // fait défiler la fenêtre jusqu'à l'étiquette juste après l'ouverture).
  useEffect(() => {
    const anchor = anchorRef.current;
    if (!open || !anchor) return;
    const follow = () => setPosition(positionFor(anchor.getBoundingClientRect()));
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [open]);

  return (
    <span
      ref={anchorRef}
      className="mr-1 inline-flex h-5 cursor-help items-center border border-line px-1.5 text-[12px] text-muted outline-none focus-visible:border-cyan"
      tabIndex={focusable ? 0 : undefined}
      aria-describedby={position ? tipId : undefined}
      // Souris seulement : un toucher émet aussi ces événements et refermerait la bulle ouverte au focus.
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") show(event);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") hide();
      }}
      onFocus={show}
      onBlur={hide}
    >
      {t(`officialFormats.${format}`)}
      {position
        ? createPortal(
            <span
              id={tipId}
              role="tooltip"
              style={position}
              className="pointer-events-none fixed z-[70] w-64 max-w-[calc(100vw-1rem)] border border-cyan/60 bg-panel p-2 text-left text-xs leading-5 text-foreground shadow-lg"
            >
              {t(`officialFormatRules.${format}`)}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}
