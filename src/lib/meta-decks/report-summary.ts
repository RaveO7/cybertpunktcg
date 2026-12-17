// Calculs des pages de rapport méta (cf. specs/decks/meta-reports) : archétypes, cartes les plus jouées,
// évolution depuis le rapport précédent. Fonctions pures : la lecture en base est dans ./reports.

import type { MetaDeckStats } from "./parse";

export type ReportLegend = { cardId: string; name: string; color: string | null; imagePath: string | null };

/** Ligne d'un deck classé : carte du catalogue (null si inconnue), sideboard et Legend signalés. */
export type ReportLine = { card: { id: string; slug: string; name: string } | null; quantity: number; sideboard: boolean; legend: boolean };

export type ReportRow = { deckId: string; placement: number; legends: ReportLegend[]; lines: ReportLine[]; stats: MetaDeckStats | null };

export type Archetype = { key: string; legends: ReportLegend[]; decks: number; bestPlacement: number };

export type TopCard = { cardId: string; slug: string; name: string; decks: number; averageCopies: number };

export type ArchetypeMove = { archetype: Archetype; from: number; to: number };

export type ArchetypeEvolution = { entered: Archetype[]; left: Archetype[]; moved: ArchetypeMove[] };

/** Archétype d'un deck : noms de ses Legends triés (deux versions d'une Legend comptent par leur nom). */
export function archetypeKey(legends: { name: string }[]): string {
  return legends
    .map((legend) => legend.name)
    .sort((a, b) => a.localeCompare(b))
    .join(" / ");
}

/** Archétypes du classement : nombre de decks et meilleure place, du mieux placé au moins bien placé. */
export function summarizeArchetypes(rows: ReportRow[]): Archetype[] {
  const byKey = new Map<string, Archetype>();
  for (const row of rows) {
    const key = archetypeKey(row.legends);
    const known = byKey.get(key);
    if (known) byKey.set(key, { ...known, decks: known.decks + 1, bestPlacement: Math.min(known.bestPlacement, row.placement) });
    else byKey.set(key, { key, legends: row.legends, decks: 1, bestPlacement: row.placement });
  }
  return [...byKey.values()].sort((a, b) => a.bestPlacement - b.bestPlacement || b.decks - a.decks || a.key.localeCompare(b.key));
}

/**
 * Cartes du deck principal (hors Legends et cartes inconnues) présentes dans le plus de decks, puis
 * celles jouées au plus grand nombre d'exemplaires, puis par nom.
 */
export function topCards(rows: ReportRow[], limit: number): TopCard[] {
  const byCard = new Map<string, { slug: string; name: string; decks: number; copies: number }>();
  for (const row of rows) {
    for (const { card, quantity, sideboard, legend } of row.lines) {
      if (!card || sideboard || legend) continue;
      const known = byCard.get(card.id) ?? { slug: card.slug, name: card.name, decks: 0, copies: 0 };
      byCard.set(card.id, { ...known, decks: known.decks + 1, copies: known.copies + quantity });
    }
  }
  return [...byCard]
    .map(([cardId, { slug, name, decks, copies }]) => ({ cardId, slug, name, decks, averageCopies: copies / decks }))
    .sort((a, b) => b.decks - a.decks || b.averageCopies - a.averageCopies || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/** Archétypes entrés, sortis, et dont la meilleure place a changé depuis le rapport précédent. */
export function compareArchetypes(current: Archetype[], previous: Archetype[]): ArchetypeEvolution {
  const before = new Map(previous.map((archetype) => [archetype.key, archetype]));
  const now = new Set(current.map((archetype) => archetype.key));
  return {
    entered: current.filter((archetype) => !before.has(archetype.key)),
    left: previous.filter((archetype) => !now.has(archetype.key)),
    moved: current.flatMap((archetype) => {
      const old = before.get(archetype.key);
      return old && old.bestPlacement !== archetype.bestPlacement ? [{ archetype, from: old.bestPlacement, to: archetype.bestPlacement }] : [];
    }),
  };
}

const WEEKLY_SLUG = /^weekly-meta-(\d{4})-w(\d{1,2})$/;

/** Titre d'un rapport : « Méta de la semaine 48 — 2026 » pour un top hebdo, sinon le nom de l'événement (nom propre). */
export function reportTitle(report: { slug: string; name: string }, weeklyTitle: (values: { week: number; year: number }) => string): string {
  const match = WEEKLY_SLUG.exec(report.slug);
  return match ? weeklyTitle({ week: Number(match[2]), year: Number(match[1]) }) : report.name;
}
