"use client";

// Tournoi officiel (importé de Melee) dans l'annuaire : pas de fiche chez nous, la carte ouvre une
// fenêtre avec la boutique (adresse, carte, Google Maps) et le lien d'inscription Melee
// (cf. specs/tournaments/discovery).

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Tag } from "@/components/tournament/ui";
import type { OfficialTournamentSummary } from "@/lib/official-events/directory";
import { formatKm, formatOfficialFee, formatStart } from "./format";
import { OfficialFormatTag } from "./OfficialFormatTag";
import { OfficialTournamentDialog } from "./OfficialTournamentDialog";
import { sourceAccent } from "./source-accent";

export function OfficialBadge() {
  const t = useTranslations("publicTournaments");
  return <span className="inline-flex h-5 shrink-0 items-center border border-cyan/60 px-1.5 text-[12px] text-cyan">{t("official")}</span>;
}

export function OfficialTournamentCard({ tournament }: { tournament: OfficialTournamentSummary }) {
  const t = useTranslations();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const fee =
    tournament.entryFee === null
      ? t("publicTournaments.priceUnknown")
      : tournament.entryFee === 0
        ? t("publicTournaments.free")
        : formatOfficialFee(tournament.entryFee, tournament.currency, locale);
  // `focusable` : bulle des règles ouvrable au toucher dans la fenêtre, survol seul sur la carte (un bouton).
  const tags = (focusable: boolean) => (
    <span className="flex flex-wrap items-center gap-1">
      {tournament.status === "started" ? <Tag tone="cyan">{t("publicTournaments.inProgress")}</Tag> : null}
      <Tag tone="yellow">{fee}</Tag>
      {tournament.format ? <OfficialFormatTag format={tournament.format} focusable={focusable} /> : null}
      {tournament.playerCap !== null ? <Tag>{t("publicTournaments.playerCap", { n: tournament.playerCap })}</Tag> : null}
    </span>
  );
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex h-full w-full flex-col gap-2 border border-line bg-panel p-3 text-left transition hover:border-cyan ${sourceAccent.official}`}
      >
        <span className="flex w-full items-start justify-between gap-2">
          <span className="text-base">{tournament.name}</span>
          <OfficialBadge />
        </span>
        {/* Base des fuseaux horaires du serveur parfois plus ancienne que celle du navigateur (ex. Alberta,
            2026) : l'heure peut différer d'une heure au rendu, sans autre conséquence. */}
        <span className="font-mono text-sm text-cyan" suppressHydrationWarning>
          {formatStart(tournament.startsAt, tournament.timeZone, locale)}
        </span>
        {tags(false)}
        <span className="mt-auto flex w-full flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>
            {tournament.storeName}
            {tournament.distanceKm !== null ? ` · ${t("geo.distance", { km: formatKm(tournament.distanceKm, locale) })}` : ""}
          </span>
          <span className="text-cyan">{t("publicTournaments.storeDetails")}</span>
        </span>
      </button>
      {open ? <OfficialTournamentDialog tournament={tournament} tags={tags(true)} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
