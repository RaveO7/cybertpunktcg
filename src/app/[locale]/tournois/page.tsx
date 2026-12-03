import { TournamentsDirectory, type SearchParams } from "@/components/public-site/tournament-pages";
import { RequireUser } from "@/components/site/RequireUser";
import { TournamentsScreen } from "@/components/tournament/TournamentsScreen";
import { privateMetadata } from "@/lib/seo/metadata";

// Page privée, derrière connexion ou ouverte par un lien à jeton : jamais indexée.
export const metadata = privateMetadata;

/**
 * Tous les tournois au même endroit : l'annuaire (officiels et créés sur l'app, mêlés par date) d'abord,
 * puis rejoindre, créer et « mes tournois ». Rendu par le serveur et affiché aussi pendant la vérification
 * de session (rien n'y dépend du compte) : la page reste en place une fois la session confirmée.
 * Session refusée : écran de connexion.
 */
export default function TournamentsPage({ searchParams }: { searchParams: SearchParams }) {
  const content = (
    <>
      <TournamentsDirectory searchParams={searchParams} />
      <TournamentsScreen />
    </>
  );
  return <RequireUser pending={content}>{content}</RequireUser>;
}
