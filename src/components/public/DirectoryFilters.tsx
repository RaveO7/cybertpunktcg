// Panneau de filtres de l'annuaire des tournois publics (cf. specs/tournaments/discovery) : point de
// recherche toujours visible, autres filtres dans un volet repliable (fermé à l'ouverture de la page).
// Composant client par son seul parent (PublicDirectory) : pas de directive propre.

import { useEffect, useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { countryName } from "@/components/geo/countries";
import { inputClass, panelClass } from "@/components/tournament/ui";
import { api } from "@/lib/client/api";
import type { DirectoryFacets } from "@/lib/tournament/directory";
import { EVENT_KINDS } from "@/lib/tournament/event-kind";
import { DEFAULT_TOURNAMENT_RADIUS_KM } from "@/lib/tournament/listing";
import { isPeriod, PERIODS, type Period } from "@/lib/tournament/periods";
import { PAGE_KEYS, type DirectoryParams } from "./directory-params";
import { NearPicker, type NearPoint } from "./NearPicker";

/** Filtres du volet repliable, comptés sur son bouton (from/to font partie de la période). */
const FOLDED_KEYS = ["source", "country", "region", "city", "period", "format", "game", "kind", "match", "price", "seats", "open"] as const;
const OFFICIAL_FORMATS = ["constructed", "sealed", "freeform"] as const;
/** Boutons d'ouverture et de fermeture du volet : sans bordure, texte discret. */
const toggleClass =
  "inline-flex h-9 items-center text-muted transition hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan";

function Chevron({ up }: { up: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-4 text-cyan ${up ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 6l5 5 5-5" />
    </svg>
  );
}

export function DirectoryFilters({
  params,
  near,
  update,
}: {
  params: DirectoryParams;
  near: NearPoint | null;
  update: (patch: DirectoryParams) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [facets, setFacets] = useState<DirectoryFacets | null>(null);
  const period: Period = isPeriod(params.period) ? params.period : "any";
  const hasFilters = Object.keys(params).some((key) => key !== "view");
  const activeCount = FOLDED_KEYS.filter((key) => params[key]).length;
  // Volet fermé à l'ouverture de la page ; ouvert, le bouton « Filtres » passe en bas à droite pour le refermer.
  const [open, setOpen] = useState(false);
  const panelId = useId();

  useEffect(() => {
    const controller = new AbortController();
    const qs = new URLSearchParams({ ...(params.country ? { country: params.country } : {}), ...(params.region ? { region: params.region } : {}) });
    api(`/api/tournaments/public/facets?${qs}`, { schema: "directoryFacetsSchema", signal: controller.signal })
      .then(setFacets)
      // Filtres de lieu indisponibles : les listes de pays, régions et villes restent vides, l'annuaire reste utilisable.
      .catch(() => undefined);
    return () => controller.abort();
  }, [params.country, params.region]);

  const select = (key: string, label: string, options: { value: string; label: string }[], all: string) => (
    <label className="flex flex-col gap-1">
      <span className="hud-label">{label}</span>
      <select className={inputClass} value={params[key] ?? ""} onChange={(event) => update({ [key]: event.target.value })}>
        <option value="">{all}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section className={`${panelClass} flex flex-col gap-3`} aria-label={t("publicTournaments.filters")}>
      <NearPicker
        value={near}
        defaultRadius={DEFAULT_TOURNAMENT_RADIUS_KM}
        onChange={(point) =>
          update(
            point
              ? { lat: String(point.lat), lng: String(point.lng), radius: String(point.radius), place: point.label, sort: params.sort || "distance" }
              : { lat: "", lng: "", radius: "", place: "", sort: params.sort === "distance" ? "" : (params.sort ?? "") },
          )
        }
      />
      {!open ? (
        <button type="button" aria-expanded={false} aria-controls={panelId} className={`${toggleClass} gap-2 self-end text-sm`} onClick={() => setOpen(true)}>
          {t("publicTournaments.filters")}
          {activeCount ? <span className="text-yellow">({activeCount})</span> : null}
          <Chevron up={false} />
        </button>
      ) : (
        <div id={panelId} className="flex flex-col gap-3">
          {/* Une seule grille : lieu, date et prix, puis nature du tournoi (deux rangées pleines sans pays choisi). */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {select(
              "source",
              t("publicTournaments.source"),
              [
                { value: "site", label: t("publicTournaments.sources.site") },
                { value: "official", label: t("publicTournaments.sources.official") },
              ],
              t("publicTournaments.sources.all"),
            )}
            {select(
              "country",
              t("geo.country"),
              (facets?.countries ?? (params.country ? [params.country] : [])).map((code) => ({ value: code, label: countryName(code, locale) })),
              t("publicTournaments.allCountries"),
            )}
            {params.country
              ? select("region", t("publicTournaments.region"), (facets?.regions ?? []).map((region) => ({ value: region, label: region })), t("publicTournaments.allRegions"))
              : null}
            {params.country
              ? select("city", t("geo.city"), (facets?.cities ?? []).map((city) => ({ value: city.key, label: city.name })), t("publicTournaments.allCities"))
              : null}
            <label className="flex flex-col gap-1">
              <span className="hud-label">{t("publicTournaments.period")}</span>
              <select className={inputClass} value={period} onChange={(event) => update({ period: event.target.value === "any" ? "" : event.target.value, from: "", to: "" })}>
                {PERIODS.map((value) => (
                  <option key={value} value={value}>
                    {t(`publicTournaments.periods.${value}`)}
                  </option>
                ))}
              </select>
            </label>
            {period === "custom" ? (
              <>
                <label className="flex flex-col gap-1">
                  <span className="hud-label">{t("publicTournaments.from")}</span>
                  <input type="date" className={inputClass} value={params.from ?? ""} onChange={(event) => update({ from: event.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="hud-label">{t("publicTournaments.to")}</span>
                  <input type="date" className={inputClass} value={params.to ?? ""} onChange={(event) => update({ to: event.target.value })} />
                </label>
              </>
            ) : null}
            {select(
              "price",
              t("publicTournaments.price"),
              [
                { value: "free", label: t("publicTournaments.free") },
                { value: "paid", label: t("publicTournaments.paid") },
              ],
              t("publicTournaments.anyPrice"),
            )}
            {select(
              "kind",
              t("publicTournaments.kind"),
              EVENT_KINDS.map((value) => ({ value, label: t(`publicTournaments.kinds.${value}`) })),
              t("publicTournaments.anyKind"),
            )}
            {select(
              "game",
              t("publicTournaments.game"),
              OFFICIAL_FORMATS.map((value) => ({ value, label: t(`publicTournaments.officialFormats.${value}`) })),
              t("publicTournaments.anyGame"),
            )}
            {select(
              "format",
              t("tournaments.formatLabel"),
              [
                { value: "boutique", label: t("tournaments.formats.boutique") },
                { value: "competitif", label: t("tournaments.formats.competitif") },
              ],
              t("publicTournaments.anyFormat"),
            )}
            {select(
              "match",
              t("tournaments.matchTypeLabel"),
              [
                { value: "bo1", label: t("tournaments.bo1") },
                { value: "bo3", label: t("tournaments.bo3") },
              ],
              t("publicTournaments.anyMatch"),
            )}
          </div>
          <div className="flex items-end justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={params.seats === "1"} onChange={(event) => update({ seats: event.target.checked ? "1" : "" })} />
                {t("publicTournaments.seatsOnly")}
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={params.open === "1"} onChange={(event) => update({ open: event.target.checked ? "1" : "" })} />
                {t("publicTournaments.openOnly")}
              </label>
            </div>
            <button type="button" aria-expanded aria-controls={panelId} className={`${toggleClass} shrink-0 gap-2 text-sm`} onClick={() => setOpen(false)}>
              {t("publicTournaments.filters")}
              <Chevron up />
            </button>
          </div>
        </div>
      )}
      {near || hasFilters ? (
        <div className="flex flex-wrap items-center gap-4 text-sm">
          {near ? (
            <label className="flex items-center gap-2">
              <span className="hud-label">{t("publicTournaments.sort")}</span>
              <select className={`${inputClass} h-8 w-auto`} value={params.sort === "date" ? "date" : "distance"} onChange={(event) => update({ sort: event.target.value })}>
                <option value="distance">{t("publicTournaments.sortDistance")}</option>
                <option value="date">{t("publicTournaments.sortDate")}</option>
              </select>
            </label>
          ) : null}
          {hasFilters ? (
            <button type="button" className="text-xs text-muted underline" onClick={() => update({ ...Object.fromEntries(PAGE_KEYS.map((key) => [key, ""])), view: params.view ?? "" })}>
              {t("publicTournaments.resetFilters")}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
