import { useState } from "react";
import { useTranslations } from "next-intl";
import { buttonClass } from "@/components/decks/ui";
import { Link } from "@/i18n/navigation";

type CopyState = { status: "idle" | "copying" } | { status: "copied"; deckId: string } | { status: "error"; message: string };

/** « Copier dans mes decks » d'un deck méta ou préconstruit, avec le lien vers la copie une fois créée. */
export function CopyDeckButton({ onCopy, unknownCopies, className = "" }: { onCopy: () => Promise<string>; unknownCopies: number; className?: string }) {
  const t = useTranslations("decks");
  const [copy, setCopy] = useState<CopyState>({ status: "idle" });

  async function runCopy() {
    setCopy({ status: "copying" });
    try {
      setCopy({ status: "copied", deckId: await onCopy() });
    } catch (error) {
      setCopy({ status: "error", message: error instanceof Error ? error.message : t("failed") });
    }
  }

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <button type="button" className={`${buttonClass} h-9 px-3 text-xs`} disabled={copy.status === "copying"} onClick={() => void runCopy()}>
        {copy.status === "copying" ? t("copyingDeck") : t("copyToMyDecks")}
      </button>
      {copy.status === "copied" ? (
        <p role="status" className="text-xs text-gain">
          {t("meta.copied")} {unknownCopies > 0 ? `${t("meta.copySkipped", { n: unknownCopies })} ` : null}
          <Link href={{ pathname: "/decks", query: { deck: copy.deckId } }} className="underline">
            {t("meta.openCopy")}
          </Link>
        </p>
      ) : null}
      {copy.status === "error" ? (
        <p role="alert" className="text-xs text-danger">
          {copy.message}
        </p>
      ) : null}
    </div>
  );
}
