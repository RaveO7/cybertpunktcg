// Fenêtre d'un tournoi officiel : la boutique (nom, adresse, distance, site ou réseau, carte, fiche
// Google Maps), le tournoi (date, statut, prix, format, places) avec le lien d'inscription Melee, et
// les prochains tournois de la boutique. La source ne donne ni téléphone ni horaires : la fiche Google
// (ouverte par son identifiant quand il est connu) les affiche.

import { useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { LazyMap, type MapMarker } from "@/components/geo/LazyMap";
import { buttonClass, primaryClass } from "@/components/tournament/ui";
import { useModal } from "@/components/use-modal";
import { googleMapsUrl } from "@/lib/geo/maps-link";
import type { OfficialTournamentSummary } from "@/lib/official-events/directory";
import { displayHost, socialKind } from "@/lib/shops/social-kind";
import type { MessageKey } from "@/i18n/translator";
import { formatKm, formatStart } from "./format";
import { OfficialStoreEvents } from "./OfficialStoreEvents";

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
      <div className="grid max-h-[90dvh] w-full max-w-lg content-start gap-3 overflow-y-auto border border-cyan bg-panel p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id={titleId} className="text-xl text-yellow">
              {tournament.storeName}
            </h2>
            <p className="text-sm">{tournament.address}</p>
            {tournament.distanceKm !== null ? (
              <p className="text-xs text-muted">{t("geo.distance", { km: formatKm(tournament.distanceKm, locale) })}</p>
            ) : null}
            {tournament.storeWebsite ? <StoreLink url={tournament.storeWebsite} /> : null}
          </div>
          <button type="button" className="h-9 shrink-0 border border-line px-3 text-sm" onClick={onClose}>
            {t("modal.close")}
          </button>
        </div>
        <LazyMap markers={markers} zoom={15} label={t("geo.mapLabel")} className="h-48 shrink-0" />
        <a className={buttonClass} href={googleMapsUrl(`${tournament.storeName}, ${tournament.address}`, tournament.placeId)} target="_blank" rel="noopener noreferrer">
          {t("publicTournaments.openMap")} <span aria-hidden="true">↗</span>
          <span className="sr-only"> ({t("publicTournaments.newTab")})</span>
        </a>
        <p className="-mt-1 text-xs text-muted">{t("publicTournaments.googleHint")}</p>
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <p className="text-base">{tournament.name}</p>
          <p className="font-mono text-sm text-cyan">{formatStart(tournament.startsAt, tournament.timeZone, locale, "long")}</p>
          {tournament.status === "open" ? <p className="text-sm text-cyan">{t("publicTournaments.registrationOpenLabel")}</p> : null}
          {tags}
        </div>
        <a className={`${primaryClass} flex h-12 items-center justify-center gap-1`} href={tournament.registrationUrl} target="_blank" rel="noopener noreferrer">
          {t("publicTournaments.registerOnMelee")} <span aria-hidden="true">↗</span>
          <span className="sr-only"> ({t("publicTournaments.newTab")})</span>
        </a>
        <OfficialStoreEvents storeId={tournament.storeId} currentId={tournament.id} />
      </div>
    </div>,
    document.body,
  );
}

/** Lien de la boutique : nom du réseau (Instagram…) ou domaine du site. */
function StoreLink({ url }: { url: string }) {
  const t = useTranslations();
  const kind = socialKind(url);
  return (
    <a href={url} target="_blank" rel="nofollow noopener noreferrer" className="self-start text-sm text-cyan underline">
      {kind ? t(`shops.socialKinds.${kind}` as MessageKey) : displayHost(url)} <span aria-hidden="true">↗</span>
      <span className="sr-only"> ({t("publicTournaments.newTab")})</span>
    </a>
  );
}
