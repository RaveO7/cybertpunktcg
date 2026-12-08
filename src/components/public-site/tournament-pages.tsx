// Tournois publics : fiche dans chaque langue (/tournois/publics/[id], /en/tournaments/[id]…),
// annuaire affiché sur l'accueil des visiteurs et en tête de la page Tournois pour les comptes connectés.

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { apiParams, cleanParams } from "@/components/public/directory-params";
import { formatStart } from "@/components/public/format";
import { PublicDirectory } from "@/components/public/PublicDirectory";
import { PublicTournamentPage } from "@/components/public/PublicTournamentPage";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { JsonLd } from "@/components/site/JsonLd";
import { directoryQuerySchema, validateSearchParams } from "@/lib/api-schemas";
import { pageMetadata } from "@/lib/seo/metadata";
import { findShopContact, hasContact } from "@/lib/shops/contact";
import { eventLd } from "@/lib/seo/structured-data";
import { directoryQueryFromParams, findPublicTournament, searchPublicTournaments } from "@/lib/tournament/directory";
import { buildPublicView } from "@/lib/tournament/public-view";
import { savedDirectoryFiltersOf } from "@/lib/tournament/saved-filters";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import type { Locale } from "@/i18n/config";
import { localizedPath } from "@/i18n/paths";
import { translatorFor } from "@/i18n/server";

// Métadonnées et page lisent le même tournoi : une seule requête par rendu.
const findTournament = cache(findPublicTournament);

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Premier rendu côté serveur de l'annuaire (paramètres d'URL nettoyés et validés). */
export async function initialTournamentDirectory(raw: Record<string, string | string[] | undefined>) {
  const params = cleanParams(raw);
  const parsed = validateSearchParams(directoryQuerySchema, apiParams(params, new Date()));
  const initial = parsed.ok ? await searchPublicTournaments(directoryQueryFromParams(parsed.data)) : null;
  return { params, initial };
}

/**
 * Annuaire complet de la page Tournois, réservée aux comptes connectés (les visiteurs le voient sur l'accueil).
 * Sans filtre dans l'URL : derniers filtres mémorisés sur le compte (enregistrés par PublicDirectory).
 */
export async function TournamentsDirectory({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  const fromUrl = Object.keys(cleanParams(query)).length > 0;
  const saved = fromUrl ? null : await savedDirectoryFiltersOf((await cookies()).get(SESSION_COOKIE)?.value);
  const { params, initial } = await initialTournamentDirectory(saved ?? query);
  return <PublicDirectory initialParams={params} initial={initial} />;
}

export async function tournamentMetadata(locale: Locale, id: string): Promise<Metadata> {
  const [tournament, t] = await Promise.all([findTournament(id), translatorFor(locale, "publicTournaments")]);
  if (!tournament) return { title: t("seo.crumb"), robots: { index: false, follow: false } };
  const view = buildPublicView(tournament);
  const when = view.startsAt ? formatStart(view.startsAt, view.timeZone, locale, "long") : null;
  const where = [view.venueName, view.city].filter(Boolean).join(", ");
  const parts = [when, where, view.shop?.name ?? null].filter((part): part is string => Boolean(part));
  return pageMetadata({
    locale,
    page: { key: "tournament", params: { id } },
    title: t("seo.itemTitle", { name: view.name }),
    description: t("seo.itemDescription", { details: parts.join(" · ") }),
    image: { url: `/og/tournament/${encodeURIComponent(id)}/${locale}`, width: 1200, height: 630, alt: view.name },
    // Tournoi annulé : la fiche reste consultable mais n'est plus indexée.
    noindex: view.status === "annule",
  });
}

export async function TournamentDetail({ locale, id }: { locale: Locale; id: string }) {
  const t = await findTournament(id);
  if (!t) notFound();
  const view = buildPublicView(t);
  const contact = view.shop && t.shopId ? await findShopContact(t.shopId) : null;
  const shopContact = contact && hasContact(contact) ? contact : null;
  return (
    <>
      <Breadcrumbs
        locale={locale}
        items={[{ name: view.name, path: localizedPath("tournament", locale, { id }) }]}
      />
      <JsonLd data={[eventLd(view, locale)]} />
      <PublicTournamentPage tournament={view} shopContact={shopContact} />
    </>
  );
}
