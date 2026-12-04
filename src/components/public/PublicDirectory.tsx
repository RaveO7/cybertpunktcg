"use client";

// Annuaire des tournois publics (cf. specs/tournaments/discovery) : tournois du site et tournois
// officiels (Melee), en liste complétée par « Voir plus » ou sur une carte. Le premier rendu vient du
// serveur. Sur la page Tournois (/tournois), les filtres sont reflétés dans l'URL (lien partageable) ;
// intégré à l'accueil (`embedded`), ils restent locaux pour ne pas se mêler à l'annuaire des boutiques
// affiché sur la même page.

import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LazyMap, type MapMarker } from "@/components/geo/LazyMap";
import { localizedPath } from "@/i18n/paths";
import { buttonClass, MY_TOURNAMENTS_ID, panelClass } from "@/components/tournament/ui";
import type { DirectoryResult } from "@/lib/tournament/directory";
import { DEFAULT_TOURNAMENT_RADIUS_KM } from "@/lib/tournament/listing";
import { DirectoryFilters } from "./DirectoryFilters";
import { apiParams, cleanParams, type DirectoryParams } from "./directory-params";
import { formatStart } from "./format";
import type { NearPoint } from "./NearPicker";
import { OfficialTournamentCard } from "./OfficialTournamentCard";
import { sourceAccent } from "./source-accent";
import { TournamentCard } from "./TournamentCard";
import { useDirectoryResults } from "./use-directory-results";
import { useSavedFilters } from "./use-saved-filters";

/** Légende du code couleur des cartes : tournois officiels et tournois créés sur l'app, mêlés par date. */
function SourceLegend() {
  const t = useTranslations("publicTournaments");
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
      {(["official", "site"] as const).map((source) => (
        <span key={source} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-3.5 ${sourceAccent[source]}`} />
          {t(`sources.${source}`)}
        </span>
      ))}
    </p>
  );
}

function nearOf(params: DirectoryParams): NearPoint | null {
  const lat = Number(params.lat);
  const lng = Number(params.lng);
  if (!params.lat || !params.lng || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, radius: Number(params.radius) || DEFAULT_TOURNAMENT_RADIUS_KM, label: params.place || "" };
}

export function PublicDirectory({
  initialParams,
  initial,
  embedded = false,
}: {
  initialParams: DirectoryParams;
  initial: DirectoryResult | null;
  embedded?: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const router = useRouter();
  const pathname = usePathname();
  const [params, setParams] = useState<DirectoryParams>(() => cleanParams(initialParams));
  const view = params.view === "map" ? "map" : "list";
  const near = nearOf(params);
  const apiQuery = apiParams(params, new Date()).toString();
  const { list, map, error, loading, loadingMore, remaining, updatedAt, loadMore } = useDirectoryResults({ apiQuery, view, initial, embedded });
  const { save: saveFilters, error: saveError } = useSavedFilters(!embedded);

  function update(patch: DirectoryParams) {
    const next = cleanParams({ ...params, ...patch });
    setParams(next);
    if (embedded) return;
    saveFilters(next);
    const qs = new URLSearchParams(next).toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const markers = useMemo<MapMarker[]>(
    () =>
      (map?.places ?? []).map((place) => ({
        lat: place.lat,
        lng: place.lng,
        highlight: place.verified,
        count: place.total,
        items: [
          ...place.items.map((item) => ({
            label: item.name,
            href: item.source === "site" ? localizedPath("tournament", locale, { id: item.id }) : item.url,
            external: item.source === "official",
            detail: formatStart(item.startsAt, item.timeZone, locale),
          })),
          ...(place.total > place.items.length ? [{ label: t("publicTournaments.mapMore", { n: place.total - place.items.length }) }] : []),
        ],
      })),
    [map, locale, t],
  );
  const circle = useMemo(() => (near ? { lat: near.lat, lng: near.lng, radiusKm: near.radius } : null), [near?.lat, near?.lng, near?.radius]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = view === "map" ? map?.total : list?.total;

  return (
    <div className={`mx-auto flex w-full min-w-0 max-w-[1100px] flex-col px-3 sm:px-4 ${embedded ? "gap-6 py-8 sm:gap-8 sm:py-10" : "gap-4 py-4 sm:gap-5 sm:py-6"}`}>
      {/* Intégré à l'accueil : l'onglet tient lieu de titre. */}
      {embedded ? null : (
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl text-yellow sm:text-4xl">{t("tournaments.title")}</h1>
          <p className="max-w-2xl text-sm text-muted">{t("publicTournaments.subtitle")}</p>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <a href={`#${MY_TOURNAMENTS_ID}`} className="text-cyan underline">
              {t("tournaments.mineLink")} ↓
            </a>
            <Link href="/boutiques" className="text-cyan underline">
              {t("publicTournaments.shopsLink")}
            </Link>
            <Link href="/compte/boutique" className="text-cyan underline">
              {t("publicTournaments.myShopLink")}
            </Link>
          </p>
        </div>
      )}

      <DirectoryFilters params={params} near={near} update={update} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <p className="hud-label" aria-live="polite">
            {loading ? t("common.loading") : total !== undefined ? t("publicTournaments.results", { n: total }) : ""}
          </p>
          <SourceLegend />
        </div>
        <div className="flex border border-line" role="group">
          {(["list", "map"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={view === mode}
              className={`h-9 px-3 text-sm ${view === mode ? "bg-panel-2 text-yellow" : "text-muted hover:text-foreground"}`}
              onClick={() => update({ view: mode === "map" ? "map" : "" })}
            >
              {mode === "map" ? t("geo.map") : t("geo.list")}
            </button>
          ))}
        </div>
      </div>

      {error ? <p className="text-sm text-danger">{t("publicTournaments.loadFailed")}</p> : null}
      {saveError ? <p className="text-sm text-danger">{t("publicTournaments.filtersNotSaved", { error: saveError })}</p> : null}

      {view === "map" ? (
        <LazyMap markers={markers} circle={circle} label={t("geo.mapLabel")} className="h-[60vh] min-h-80" />
      ) : list && list.entries.length === 0 ? (
        <p className={`${panelClass} text-sm text-muted`}>{t("publicTournaments.noResults")}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list?.entries.map((entry) => (
            <li key={`${entry.source}:${entry.id}`}>
              {entry.source === "site" ? <TournamentCard tournament={entry} /> : <OfficialTournamentCard tournament={entry} />}
            </li>
          ))}
        </ul>
      )}

      {view === "list" && remaining > 0 ? (
        <button type="button" className={`${buttonClass} self-center`} disabled={loadingMore} onClick={() => void loadMore()}>
          {loadingMore ? t("common.loading") : t("publicTournaments.showMore", { n: remaining })}
        </button>
      ) : null}

      <p className="text-xs text-muted">
        {updatedAt
          ? t("publicTournaments.officialSource", { date: format.dateTime(new Date(updatedAt), { dateStyle: "long" }) })
          : t("publicTournaments.officialSourcePending")}
      </p>
    </div>
  );
}
