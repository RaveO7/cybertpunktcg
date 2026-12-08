"use client";

// Tournoi officiel (importé de Melee) dans l'annuaire : pas de fiche chez nous, la carte ouvre
// la page d'inscription Melee dans un nouvel onglet (cf. specs/tournaments/discovery). Le lien
// d'inscription couvre toute la carte (::after) ; seul le lien Google Maps passe au-dessus.

import { useLocale, useTranslations } from "next-intl";
import { Tag } from "@/components/tournament/ui";
import { googleMapsUrl } from "@/lib/geo/maps-link";
import type { OfficialTournamentSummary } from "@/lib/official-events/directory";
import { formatKm, formatOfficialFee, formatStart } from "./format";
import { sourceAccent } from "./source-accent";

export function OfficialBadge() {
  const t = useTranslations("publicTournaments");
  return <span className="inline-flex h-5 shrink-0 items-center border border-cyan/60 px-1.5 text-[12px] text-cyan">{t("official")}</span>;
}

export function OfficialTournamentCard({ tournament }: { tournament: OfficialTournamentSummary }) {
  const t = useTranslations();
  const locale = useLocale();
  const fee =
    tournament.entryFee === null
      ? t("publicTournaments.priceUnknown")
      : tournament.entryFee === 0
        ? t("publicTournaments.free")
        : formatOfficialFee(tournament.entryFee, tournament.currency, locale);
  return (
    <div className={`relative flex h-full flex-col gap-2 border border-line bg-panel p-3 transition hover:border-cyan has-[a:focus-visible]:border-cyan ${sourceAccent.official}`}>
      <span className="flex items-start justify-between gap-2">
        <a href={tournament.registrationUrl} target="_blank" rel="noopener noreferrer" className="text-base after:absolute after:inset-0">
          {tournament.name}
        </a>
        <OfficialBadge />
      </span>
      {/* Base des fuseaux horaires du serveur parfois plus ancienne que celle du navigateur (ex. Alberta,
          2026) : l'heure peut différer d'une heure au rendu, sans autre conséquence. */}
      <span className="font-mono text-sm text-cyan" suppressHydrationWarning>
        {formatStart(tournament.startsAt, tournament.timeZone, locale)}
      </span>
      <span className="text-sm text-muted">
        {tournament.address}
        {tournament.distanceKm !== null ? ` · ${t("geo.distance", { km: formatKm(tournament.distanceKm, locale) })}` : ""}
      </span>
      <a
        href={googleMapsUrl(`${tournament.storeName}, ${tournament.address}`)}
        target="_blank"
        rel="noopener noreferrer"
        className="relative z-10 self-start text-xs text-cyan underline"
      >
        {t("publicTournaments.openMap")} <span aria-hidden="true">↗</span>
        <span className="sr-only"> ({t("publicTournaments.newTab")})</span>
      </a>
      <span className="flex flex-wrap items-center gap-1">
        {tournament.status === "started" ? <Tag tone="cyan">{t("publicTournaments.inProgress")}</Tag> : null}
        <Tag tone="yellow">{fee}</Tag>
        {tournament.format ? <Tag>{t(`publicTournaments.officialFormats.${tournament.format}`)}</Tag> : null}
        {tournament.playerCap !== null ? <Tag>{t("publicTournaments.playerCap", { n: tournament.playerCap })}</Tag> : null}
      </span>
      <span className="mt-auto flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>{tournament.storeName}</span>
        <span className="text-cyan">
          {t("publicTournaments.registerOnMelee")} <span aria-hidden="true">↗</span>
          <span className="sr-only"> ({t("publicTournaments.newTab")})</span>
        </span>
      </span>
    </div>
  );
}
