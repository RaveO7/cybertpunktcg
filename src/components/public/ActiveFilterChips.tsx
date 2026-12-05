// Filtres actifs de l'annuaire des tournois, toujours visibles (même volet fermé) : une étiquette par
// filtre, retirée d'un clic. Composant client par son seul parent (DirectoryFilters) : pas de directive propre.

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { countryName } from "@/components/geo/countries";
import type { DirectoryFacets } from "@/lib/tournament/directory";
import { EVENT_KINDS, type EventKind } from "@/lib/tournament/event-kind";
import { isPeriod } from "@/lib/tournament/periods";
import type { DirectoryParams } from "./directory-params";
import type { NearPoint } from "./NearPicker";

type Chip = { id: string; text: string; clear: DirectoryParams };

const OFFICIAL_FORMATS = ["constructed", "sealed", "freeform"] as const;
const isEventKind = (value: string | undefined): value is EventKind => (EVENT_KINDS as readonly (string | undefined)[]).includes(value);
const isOfficialFormat = (value: string | undefined): value is (typeof OFFICIAL_FORMATS)[number] =>
  (OFFICIAL_FORMATS as readonly (string | undefined)[]).includes(value);

export function ActiveFilterChips({
  params,
  near,
  facets,
  update,
}: {
  params: DirectoryParams;
  near: NearPoint | null;
  facets: DirectoryFacets | null;
  update: (patch: DirectoryParams) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const labelled = (label: string, value: string) => t("publicTournaments.activeFilter", { label, value });
  const day = (value: string | undefined) => (value ? format.dateTime(new Date(`${value}T12:00:00`), { day: "numeric", month: "short" }) : "…");

  const chips: Chip[] = [];
  if (near) {
    chips.push({
      id: "near",
      text: t("geo.around", { label: near.label || t("geo.aroundMe"), radius: near.radius }),
      clear: { lat: "", lng: "", radius: "", place: "", sort: "" },
    });
  }
  if (params.source === "site" || params.source === "official") {
    chips.push({ id: "source", text: labelled(t("publicTournaments.source"), t(`publicTournaments.sources.${params.source}`)), clear: { source: "" } });
  }
  if (params.country) {
    chips.push({ id: "country", text: labelled(t("geo.country"), countryName(params.country, locale)), clear: { country: "", region: "", city: "" } });
  }
  if (params.region) {
    chips.push({ id: "region", text: labelled(t("publicTournaments.region"), params.region), clear: { region: "", city: "" } });
  }
  if (params.city) {
    const name = facets?.cities.find((city) => city.key === params.city)?.name ?? params.city;
    chips.push({ id: "city", text: labelled(t("geo.city"), name), clear: { city: "" } });
  }
  if (isPeriod(params.period) && params.period !== "any") {
    const value =
      params.period === "custom"
        ? t("publicTournaments.dateRange", { from: day(params.from), to: day(params.to) })
        : t(`publicTournaments.periods.${params.period}`);
    chips.push({ id: "period", text: labelled(t("publicTournaments.period"), value), clear: { period: "", from: "", to: "" } });
  }
  if (params.price === "free" || params.price === "paid") {
    chips.push({ id: "price", text: labelled(t("publicTournaments.price"), t(`publicTournaments.${params.price}`)), clear: { price: "" } });
  }
  if (isEventKind(params.kind)) {
    chips.push({ id: "kind", text: labelled(t("publicTournaments.kind"), t(`publicTournaments.kinds.${params.kind}`)), clear: { kind: "" } });
  }
  if (isOfficialFormat(params.game)) {
    chips.push({ id: "game", text: labelled(t("publicTournaments.game"), t(`publicTournaments.officialFormats.${params.game}`)), clear: { game: "" } });
  }
  if (params.format === "boutique" || params.format === "competitif") {
    chips.push({ id: "format", text: labelled(t("tournaments.formatLabel"), t(`tournaments.formats.${params.format}`)), clear: { format: "" } });
  }
  if (params.match === "bo1" || params.match === "bo3") {
    chips.push({ id: "match", text: labelled(t("tournaments.matchTypeLabel"), params.match === "bo1" ? "Bo1" : "Bo3"), clear: { match: "" } });
  }
  if (params.seats === "1") chips.push({ id: "seats", text: t("publicTournaments.seatsOnly"), clear: { seats: "" } });
  if (params.open === "1") chips.push({ id: "open", text: t("publicTournaments.openOnly"), clear: { open: "" } });
  if (params.shop) chips.push({ id: "shop", text: labelled(t("publicTournaments.shopFilter"), params.shop), clear: { shop: "" } });

  if (!chips.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label={t("publicTournaments.activeFilters")}>
      {chips.map((chip) => (
        <li key={chip.id} className="inline-flex h-8 items-center gap-1 border border-cyan/60 bg-panel-2 pl-3 text-sm text-cyan">
          {chip.text}
          <button
            type="button"
            className="inline-flex size-8 items-center justify-center text-muted transition hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan"
            aria-label={t("publicTournaments.removeFilter", { label: chip.text })}
            onClick={() => update(chip.clear)}
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  );
}
