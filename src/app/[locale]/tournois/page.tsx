import { TournamentsDirectory, type SearchParams } from "@/components/public-site/tournament-pages";
import { RequireUser } from "@/components/site/RequireUser";
import { LearnLinks } from "@/components/tournament/LearnLinks";
import { TournamentsScreen } from "@/components/tournament/TournamentsScreen";
import { privateMetadata } from "@/lib/seo/metadata";

// Page privée, derrière connexion ou ouverte par un lien à jeton : jamais indexée.
export const metadata = privateMetadata;

/**
 * Tous les tournois au même endroit : rejoindre avec un code (urgent sur place), organiser et « mes tournois »
 * d'abord, puis l'annuaire (officiels et créés sur l'app, mêlés par date) et les règles du jeu. Rendu par le serveur et affiché aussi pendant la vérification
 * de session (rien n'y dépend du compte) : la page reste en place une fois la session confirmée.
 * Session refusée : écran de connexion.
 */
export default function TournamentsPage({ searchParams }: { searchParams: SearchParams }) {
  const content = (
    <>
      <TournamentsScreen />
      <TournamentsDirectory searchParams={searchParams} />
      <LearnLinks />
    </>
  );
  return <RequireUser pending={content}>{content}</RequireUser>;
}
