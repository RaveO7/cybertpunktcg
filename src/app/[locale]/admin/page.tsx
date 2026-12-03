import { MetaImportAdmin } from "@/components/decks/meta/MetaImportAdmin";
import { privateMetadata } from "@/lib/seo/metadata";

// Page d'administration, derrière connexion : jamais indexée.
export const metadata = privateMetadata;

export default function AdminPage() {
  return <MetaImportAdmin />;
}
