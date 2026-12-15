import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DecksScreen, DecksSkeleton } from "@/components/DecksScreen";
import { DecksTabs } from "@/components/decks/DecksTabs";
import { NewDeckButton } from "@/components/decks/NewDeckButton";
import { RequireUser } from "@/components/site/RequireUser";
import { cardLanguage } from "@/lib/cards/default-printing";
import { listMetaDecks } from "@/lib/meta-decks/read";
import { listPreconDecks } from "@/lib/precon-decks/read";
import { prisma } from "@/lib/prisma";
import { privateMetadata } from "@/lib/seo/metadata";

// Page privée, derrière connexion ou ouverte par un lien à jeton : jamais indexée.
export const metadata = privateMetadata;

// Decks méta et starter decks d'inspiration (montrés sans deck) : page statique régénérée chaque heure, l'import est quotidien.
export const revalidate = 3600;

/** Decks méta proposés à un utilisateur qui n'a encore aucun deck. */
const INSPIRATION_DECKS = 3;

/**
 * Titre et intro rendus par le serveur, hors de la vérification de session (RequireUser porté par la page,
 * voir AppFrame) : affichés dès le HTML et jamais recréés ensuite, sinon Lighthouse mobile compterait leur
 * nouvel affichage comme LCP, après tout le JS. Masqués sous l'éditeur d'un deck et l'écran de connexion
 * (`data-hides-page-header`).
 */
export default async function DecksPage({ params }: PageProps<"/[locale]/decks">) {
  const language = cardLanguage((await params).locale);
  const [t, { decks: metaDecks }, precons] = await Promise.all([
    getTranslations("decks"),
    listMetaDecks(prisma, "played", INSPIRATION_DECKS, language),
    listPreconDecks(prisma, language),
  ]);
  return (
    <div className="group/decks flex min-w-0 flex-col">
      <div className="mx-auto flex w-full min-w-0 max-w-[1100px] flex-wrap items-end justify-between gap-3 px-3 pt-4 group-has-[[data-hides-page-header]]/decks:hidden sm:px-4 sm:pt-6">
        <div>
          <h1 className="text-2xl text-yellow sm:text-4xl">{t("title")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">{t("subtitle")}</p>
        </div>
        <NewDeckButton />
        <div className="w-full">
          <DecksTabs current="mine" />
        </div>
      </div>
      <RequireUser pending={<DecksSkeleton />}>
        <Suspense fallback={<DecksSkeleton />}>
          <DecksScreen metaDecks={metaDecks} precons={precons} />
        </Suspense>
      </RequireUser>
    </div>
  );
}
