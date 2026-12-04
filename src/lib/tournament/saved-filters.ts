// Filtres de l'annuaire des tournois mémorisés sur le compte : enregistrés à chaque changement sur
// /tournois, remis à la prochaine ouverture de la page sans filtre dans l'URL.

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { userFromSessionToken } from "@/lib/auth";

const storedFiltersSchema = z.record(z.string(), z.string());

export type SavedDirectoryFilters = z.infer<typeof storedFiltersSchema>;

/**
 * Filtres enregistrés ; aucun filtre → colonne vide, la page s'ouvre sans filtre. Point « Autour de moi »
 * (position de l'appareil, sans nom de ville) jamais gardé : la spec discovery interdit d'enregistrer la
 * position de l'utilisateur côté serveur. Une ville choisie, elle, est gardée avec son rayon.
 */
export async function saveDirectoryFilters(userId: string, filters: SavedDirectoryFilters) {
  const { lat: _lat, lng: _lng, radius: _radius, ...withoutPoint } = filters;
  const kept = filters.place ? filters : withoutPoint;
  const tournamentFilters = Object.keys(kept).length ? JSON.stringify(kept) : null;
  await prisma.user.update({ where: { id: userId }, data: { tournamentFilters }, select: { id: true } });
}

/** Filtres mémorisés du compte de la session, null sans session ni filtre enregistré. */
export async function savedDirectoryFiltersOf(sessionToken: string | undefined): Promise<SavedDirectoryFilters | null> {
  if (!sessionToken) return null;
  const user = await userFromSessionToken(sessionToken);
  if (!user?.tournamentFilters) return null;
  // Valeur écrite par saveDirectoryFilters ; illisible (format changé) : page ouverte sans filtre.
  let raw: unknown;
  try {
    raw = JSON.parse(user.tournamentFilters);
  } catch {
    return null;
  }
  const parsed = storedFiltersSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
