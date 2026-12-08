import { z } from "zod";
import { LOCALES } from "@/i18n/config";
import { PERIOD_DAYS } from "../admin-stats/period";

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
