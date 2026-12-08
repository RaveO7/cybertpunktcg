// Fenêtre d'un tournoi officiel : la boutique (nom, adresse, distance, carte, Google Maps) et le
// tournoi (date, prix, format) avec le lien d'inscription Melee. Les boutiques officielles n'ont pas
// d'autres coordonnées dans la source : Google Maps donne horaires et téléphone.

import { useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { LazyMap, type MapMarker } from "@/components/geo/LazyMap";
import { buttonClass, primaryClass } from "@/components/tournament/ui";
import { useModal } from "@/components/use-modal";
import { googleMapsUrl } from "@/lib/geo/maps-link";
import type { OfficialTournamentSummary } from "@/lib/official-events/directory";
import { formatKm, formatStart } from "./format";

export function OfficialTournamentDialog({
  tournament,
  tags,
  onClose,
}: {
  tournament: OfficialTournamentSummary;
  /** Prix, format et places, déjà affichés sur la carte. */
  tags: React.ReactNode;
  onClose: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const dialogRef = useRef<HTMLDivElement>(null);
  useModal(dialogRef, { onClose });
  const markers = useMemo<MapMarker[]>(
    () => [{ lat: tournament.lat, lng: tournament.lng, highlight: true, items: [{ label: tournament.storeName, href: "#" }] }],
    [tournament.lat, tournament.lng, tournament.storeName],
  );
  const titleId = `official-${tournament.id}-title`;

  return createPortal(
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col gap-3 overflow-y-auto border border-cyan bg-panel p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id={titleId} className="text-xl text-yellow">
              {tournament.storeName}
            </h2>
            <p className="text-sm">{tournament.address}</p>
            {tournament.distanceKm !== null ? (
              <p className="text-xs text-muted">{t("geo.distance", { km: formatKm(tournament.distanceKm, locale) })}</p>
            ) : null}
          </div>
          <button type="button" className="h-9 shrink-0 border border-line px-3 text-sm" onClick={onClose}>
            {t("modal.close")}
          </button>
        </div>
        <LazyMap markers={markers} zoom={15} label={t("geo.mapLabel")} className="h-48 shrink-0" />
        <a className={buttonClass} href={googleMapsUrl(`${tournament.storeName}, ${tournament.address}`)} target="_blank" rel="noopener noreferrer">
          {t("publicTournaments.openMap")} <span aria-hidden="true">↗</span>
          <span className="sr-only"> ({t("publicTournaments.newTab")})</span>
        </a>
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <p className="text-base">{tournament.name}</p>
          <p className="font-mono text-sm text-cyan">{formatStart(tournament.startsAt, tournament.timeZone, locale, "long")}</p>
          {tags}
        </div>
        <a className={`${primaryClass} flex h-12 items-center justify-center gap-1`} href={tournament.registrationUrl} target="_blank" rel="noopener noreferrer">
          {t("publicTournaments.registerOnMelee")} <span aria-hidden="true">↗</span>
          <span className="sr-only"> ({t("publicTournaments.newTab")})</span>
        </a>
      </div>
    </div>,
    document.body,
  );
}
