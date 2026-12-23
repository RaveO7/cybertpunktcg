"use client";

import { useSelectedLayoutSegments } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { Header } from "@/components/Header";
import { BottomNav } from "@/components/header/BottomNav";
import { Footer } from "@/components/Footer";
import { OfflineBanner } from "@/components/OfflineSupport";
import { LegacyLocalePreference, PreferredLanguageRedirect } from "@/components/site/PreferredLanguageRedirect";
import { RequireUser } from "@/components/site/RequireUser";
import { LEGAL_PATHS, WISHLIST_ENABLED } from "@/lib/site";
import { publicRouteOfPath } from "@/i18n/paths";
import { useInternalPathname } from "@/i18n/useInternalPathname";

// Pages privées qui portent leur propre RequireUser, pour afficher dès le HTML du serveur ce qui ne dépend pas
// du compte (voir leur page.tsx). Chemins internes exacts : les sous-pages (tournois publics, console d'un
// tournoi…) gardent le RequireUser d'ici.
const PAGES_GUARDING_THEMSELVES = ["/decks", "/tournois", "/parametres", "/investissement"];

export function AppFrame({ children }: { children: React.ReactNode }) {
  // Chemin interne (segments français, sans préfixe de langue) : mêmes règles dans toutes les langues.
  const t = useTranslations();
  const pathname = useInternalPathname();
  const { session, error } = useCollection();
  const isSharedView = pathname.startsWith("/classeur/");
  // Deck partagé (/deck/…) : lisible sans compte, comme le classeur partagé.
  const isSharedDeck = pathname.startsWith("/deck/");
  // Decks méta : données publiques, la complétion s'ajoute seulement pour un compte connecté.
  const isMetaDecks = pathname === "/decks/meta" || pathname.startsWith("/decks/meta/");
  // Pages joueur d'un tournoi (/t/…), pages publiques bilingues (accueil, catalogue, tutoriel, tournois
  // publics, boutiques), connexion et pages légales : ouvertes aux invités sans compte. L'accueil
  // protège lui-même le tableau de bord des utilisateurs connectés.
  const isPublicPage =
    isSharedView ||
    isSharedDeck ||
    isMetaDecks ||
    pathname.startsWith("/t/") ||
    publicRouteOfPath(pathname) !== null ||
    LEGAL_PATHS.includes(pathname) ||
    pathname === "/connexion/mot-de-passe" ||
    // Fonctionnalité pas encore publiée : la page répond 404, inutile de passer par la connexion.
    (pathname === "/souhaits" && !WISHLIST_ENABLED);
  // Tableau de bord : servi à l'adresse de l'accueil (chemin interne « / », public), mais réservé aux comptes
  // comme les autres pages privées. Il porte déjà son propre RequireUser.
  const isDashboard = useSelectedLayoutSegments()[0] === "tableau-de-bord";
  const privatePage = !isPublicPage || isDashboard;
  const guardsItself = PAGES_GUARDING_THEMSELVES.includes(pathname);
  // Le didacticiel occupe toute la hauteur : pas de pied de page.
  // Écran de démarrage d'une page réservée aux comptes (voir RequireUser) : pas de pied de page, qui serait
  // seul en bas de l'écran puis repoussé par le contenu à son arrivée (décalage de mise en page).
  const awaitingSession = privatePage && (session === "unknown" || session === "guest") && !error;
  const showFooter = !pathname.startsWith("/comment-jouer") && !awaitingSession;
  const content = isPublicPage || guardsItself ? children : <RequireUser>{children}</RequireUser>;
  return (
    <div className="relative flex h-dvh flex-col overflow-clip">
      <a
        href="#contenu"
        className="sr-only bg-yellow px-3 py-2 text-sm font-semibold text-black focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100]"
      >
        {t("common.skipToContent")}
      </a>
      <Header privatePage={privatePage} />
      <OfflineBanner />
      <LegacyLocalePreference />
      <PreferredLanguageRedirect />
      <main id="contenu" tabIndex={-1} className="outline-none app-main @container/main px-safe relative flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain [container-type:size]">
        {content}
        {showFooter ? <Footer /> : null}
      </main>
      <BottomNav />
    </div>
  );
}
