// Règles pures de l'import officiel (cf. specs/tournaments/official-import) : tournois retenus,
// conversion en lignes de base, devise, boutiques à créer / modifier / supprimer.

import type { SourceEvent, SourceStore } from "./source";

export type OfficialFormat = "constructed" | "sealed" | "freeform";
export type OfficialStatus = "open" | "started";

export type StoreRow = {
  id: string;
  name: string;
  address: string;
  country: string;
  lat: number;
  lng: number;
  website: string | null;
  placeId: string | null;
};

export type EventRow = {
  id: string;
  storeId: string;
  name: string;
  startsAt: Date;
  timeZone: string;
  format: OfficialFormat | null;
  entryFee: number | null;
  currency: string | null;
  playerCap: number | null;
  status: OfficialStatus;
  registrationUrl: string;
};

const STATUSES: Record<string, OfficialStatus> = { NotStarted: "open", Started: "started" };
const FORMATS: Record<string, OfficialFormat> = { Constructed: "constructed", Sealed: "sealed", FreeForm: "freeform" };
const MELEE_PREFIX = "https://melee.gg/";

// Devise par pays, limitée aux pays présents dans la source (relevé du 2026-11-28).
const EURO = ["AT", "AX", "BE", "BG", "CY", "DE", "EE", "ES", "FI", "FR", "GF", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "ME", "MT", "NL", "PT", "RE", "SI", "SK"];
const CURRENCIES: Record<string, string> = {
  ...Object.fromEntries(EURO.map((code) => [code, "EUR"])),
  ...Object.fromEntries(["GB", "GI", "IM", "JE"].map((code) => [code, "GBP"])),
  ...Object.fromEntries(["US", "PR", "VI", "GU"].map((code) => [code, "USD"])),
  AE: "AED", AL: "ALL", AR: "ARS", AU: "AUD", BA: "BAM", BB: "BBD", BH: "BHD", BR: "BRL", CA: "CAD", CH: "CHF",
  CL: "CLP", CO: "COP", CR: "CRC", CZ: "CZK", DK: "DKK", GT: "GTQ", HK: "HKD", HN: "HNL", HU: "HUF", ID: "IDR",
  IS: "ISK", KR: "KRW", KW: "KWD", MO: "MOP", MX: "MXN", MY: "MYR", NI: "NIO", NO: "NOK", NZ: "NZD", PH: "PHP",
  PL: "PLN", QA: "QAR", RO: "RON", RS: "RSD", SA: "SAR", SE: "SEK", SG: "SGD", TH: "THB", TR: "TRY", TW: "TWD",
  UA: "UAH", VE: "VES", VN: "VND", ZA: "ZAR",
};

/** Devise d'un pays, ou null s'il est inconnu (le montant s'affiche alors sans symbole). */
export function currencyForCountry(country: string) {
  return CURRENCIES[country] ?? null;
}

function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    // Fuseau inconnu de ce moteur : l'événement sera affiché en UTC.
    return false;
  }
}

export function toStoreRow(store: SourceStore): StoreRow {
  return {
    id: store.id,
    name: store.storeName,
    address: store.addressFormatted,
    country: store.country,
    lat: store.lat,
    lng: store.lng,
    website: cleanWebsite(store.socialWebsite),
    placeId: store.placeId ?? null,
  };
}

/**
 * Lien saisi librement par la boutique : premier lien http(s) du texte (« www.x.fr » accepté),
 * sinon null. Jamais d'autre protocole (javascript:, mailto:…) : il est affiché comme lien.
 */
export function cleanWebsite(raw: string | null | undefined): string | null {
  const text = raw?.trim();
  if (!text) return null;
  const candidate = text.match(/https?:\/\/[^\s,;]+/i)?.[0] ?? (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) ? `https://${text}` : null);
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") ? url.href : null;
  } catch {
    // Texte qui ressemble à un lien sans en être un : la boutique reste sans site.
    return null;
  }
}

/** Tournoi publié (inscriptions ouvertes ou en cours) avec un lien Melee, sinon null. */
export function toEventRow(event: SourceEvent, store: StoreRow): EventRow | null {
  const status = STATUSES[event.statusName];
  if (!status || !event.registrationUrl.startsWith(MELEE_PREFIX)) return null;
  return {
    id: event.id,
    storeId: store.id,
    name: event.name,
    startsAt: new Date(event.startsAt),
    timeZone: isTimeZone(event.timeZone) ? event.timeZone : "UTC",
    format: (event.format && FORMATS[event.format]) || null,
    entryFee: event.entryFee,
    currency: event.entryFee === null ? null : currencyForCountry(store.country),
    playerCap: event.playerCap,
    status,
    registrationUrl: event.registrationUrl,
  };
}

/** Liste de boutiques manifestement tronquée : moins de la moitié des boutiques déjà connues. */
export function isTruncated(knownCount: number, incomingCount: number) {
  return incomingCount === 0 || incomingCount < knownCount / 2;
}

function sameStore(a: StoreRow, b: StoreRow) {
  return a.name === b.name && a.address === b.address && a.country === b.country && a.lat === b.lat && a.lng === b.lng && a.website === b.website && a.placeId === b.placeId;
}

export function planStoreChanges(existing: StoreRow[], incoming: StoreRow[]) {
  const known = new Map(existing.map((row) => [row.id, row]));
  const seen = new Set(incoming.map((row) => row.id));
  return {
    create: incoming.filter((row) => !known.has(row.id)),
    update: incoming.filter((row) => {
      const previous = known.get(row.id);
      return previous !== undefined && !sameStore(previous, row);
    }),
    removeIds: existing.filter((row) => !seen.has(row.id)).map((row) => row.id),
  };
}
