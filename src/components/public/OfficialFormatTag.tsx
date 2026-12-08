// Format d'un tournoi officiel (Construit, Scellé, Format libre) avec ses règles en bulle au survol.
// `focusable` : dans la fenêtre du tournoi, la bulle s'ouvre aussi au focus (toucher sur mobile).
// Sur la carte de l'annuaire (un bouton), pas de focus imbriqué : survol seulement.

import { useId } from "react";
import { useTranslations } from "next-intl";
import type { OfficialFormat } from "@/lib/official-events/mapping";

export function OfficialFormatTag({ format, focusable }: { format: OfficialFormat; focusable: boolean }) {
  const t = useTranslations("publicTournaments");
  const tipId = useId();
  return (
    <span
      className="group relative mr-1 inline-flex h-5 cursor-help items-center border border-line px-1.5 text-[12px] text-muted outline-none focus-visible:border-cyan"
      tabIndex={focusable ? 0 : undefined}
      aria-describedby={tipId}
    >
      {t(`officialFormats.${format}`)}
      <span
        id={tipId}
        role="tooltip"
        className="pointer-events-none absolute top-full left-0 z-20 mt-1 hidden w-64 max-w-[80vw] border border-cyan/60 bg-panel p-2 text-left text-xs leading-5 text-foreground shadow-lg group-hover:block group-focus:block"
      >
        {t(`officialFormatRules.${format}`)}
      </span>
    </span>
  );
}
