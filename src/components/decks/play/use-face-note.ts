import { useTranslations } from "next-intl";
import type { CardFace } from "@/lib/deck-play";

/** Mention d'un effet qui n'est pas celui d'une impression officielle : traduction du site ou texte anglais. */
export function useFaceNote() {
  const t = useTranslations("decks.play");
  return (face: CardFace) => (face.source === "site" ? t("siteTranslation") : face.source === "english" ? t("englishText") : null);
}
