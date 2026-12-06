import { notFound } from "next/navigation";
import { MetaDeckView } from "@/components/decks/meta/MetaDeckView";
import { getMetaDeck } from "@/lib/meta-decks/read";
import { getPreconDeck } from "@/lib/precon-decks/read";
import { prisma } from "@/lib/prisma";
import { privateMetadata } from "@/lib/seo/metadata";

// Page publique mais non indexée, comme l'onglet Méta.
export const metadata = privateMetadata;

// Rendue à la première visite puis gardée une heure : l'import des decks méta est quotidien.
export const revalidate = 3600;

/** Page d'un deck méta (identifiant en base) ou d'un starter deck (identifiant de src/lib/precon-decks). */
export default async function MetaDeckPage({ params }: PageProps<"/[locale]/decks/meta/[id]">) {
  const { id } = await params;
  const precon = await getPreconDeck(prisma, id);
  if (precon) return <MetaDeckView deck={precon} product={precon.name} starterSet={precon.setCode} />;
  const deck = await getMetaDeck(prisma, id);
  if (!deck) notFound();
  return <MetaDeckView deck={deck} />;
}
