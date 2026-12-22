import { z } from "zod";
import { LOCALES } from "@/i18n/config";
import { PERIOD_DAYS } from "../admin-stats/period";
import { CLICK_TARGETS, MAX_CLICKS_PER_PAGE } from "../audience/clicks";
import { USAGE_VALUE_MAX } from "../audience/usage-event-names";

const filterValue = z.string().min(1).max(300).optional();

/** Période et filtres d'audience des statistiques d'administration (GET /api/admin/statistics?days=7|30|90&country=FR…). */
export const adminStatisticsQuerySchema = z.object({
  days: z.coerce.number().pipe(z.literal(PERIOD_DAYS)),
  path: filterValue,
  referrer: filterValue,
  country: filterValue,
  locale: filterValue,
  device: filterValue,
});

/** Page vue envoyée par le navigateur (POST /api/stats/view) : chemin interne, langue, source externe éventuelle. */
export const pageViewSchema = z.object({
  path: z.string().startsWith("/").max(300),
  locale: z.enum(LOCALES),
  referrer: z.string().max(500).optional(),
});

/**
 * Événement d'usage envoyé par le navigateur (POST /api/stats/event) : seuls ceux que le serveur ne voit pas
 * (recherche et filtres faits dans le navigateur, import de deck appliqué localement). Les ajouts de cartes sont
 * enregistrés par leurs routes, jamais reçus du navigateur.
 */
export const usageEventSchema = z.object({
  name: z.enum(["search", "filter", "import"]),
  value: z.string().trim().min(1).max(USAGE_VALUE_MAX),
  count: z.number().int().min(0).max(100_000).optional(),
  locale: z.enum(LOCALES),
});

/** Lot de clics d'une page (POST /api/stats/clicks), cf. specs/site/click-map. */
export const clickBatchSchema = z.object({
  path: z.string().startsWith("/").max(300),
  viewport: z.number().int().min(200).max(8000),
  clicks: z
    .array(
      z.object({
        x: z.number().int().min(0).max(1000),
        y: z.number().int().min(0).max(1_000_000),
        target: z.enum(CLICK_TARGETS),
        rage: z.boolean(),
        dead: z.boolean(),
      }),
    )
    .min(1)
    .max(MAX_CLICKS_PER_PAGE),
});

/** Carte des clics d'une page (GET /api/admin/click-map?days=30&device=mobile&path=/cartes). */
export const clickMapQuerySchema = z.object({
  days: z.coerce.number().pipe(z.literal(PERIOD_DAYS)),
  device: z.enum(["mobile", "desktop"]),
  path: z.string().startsWith("/").max(300).optional(),
});

/** Emplacements des liens d'achat CardNexus mesurés (cf. specs/site/outbound-clicks). */
export const OUTBOUND_PLACEMENTS = ["card", "printing", "modal", "deck", "wishlist"] as const;
export type OutboundPlacement = (typeof OUTBOUND_PLACEMENTS)[number];

/**
 * Clic sur un lien d'achat CardNexus (POST /api/stats/outbound) : le deck n'a pas de carte (panier de plusieurs
 * cartes), les autres emplacements portent le slug public de la leur.
 */
export const outboundClickSchema = z.union([
  z.strictObject({ placement: z.literal("deck"), locale: z.enum(LOCALES) }),
  z.strictObject({ placement: z.enum(["card", "printing", "modal", "wishlist"]), card: z.string().min(1).max(200), locale: z.enum(LOCALES) }),
]);
