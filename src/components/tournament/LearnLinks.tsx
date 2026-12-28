import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { panelClass } from "./ui";

/** Bas de la page Tournois : parcours débutant et règles du jeu. */
export function LearnLinks() {
  const t = useTranslations("tournaments");
  const linkClass = `${panelClass} flex min-h-12 items-center justify-between gap-3 hover:border-cyan`;
  return (
    <section className="mx-auto flex w-full max-w-[1100px] flex-col gap-3 px-3 pb-6 sm:px-4">
      <h2 className="text-xl text-cyan">{t("learnTitle")}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Link href={{ pathname: "/comment-jouer", query: { parcours: "1" } }} className={linkClass}>
          {t("learnPath")} <span aria-hidden="true">→</span>
        </Link>
        <Link href="/comment-jouer" className={linkClass}>
          {t("learnRules")} <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  );
}
