import { PasswordResetScreen } from "@/components/site/PasswordResetScreen";
import { privateMetadata } from "@/lib/seo/metadata";

// Ouverte depuis l'écran de connexion ou par un lien reçu par e-mail : jamais indexée.
export const metadata = privateMetadata;

export default function PasswordResetPage() {
  return <PasswordResetScreen />;
}
