import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/** Onglets « Mes decks / Méta » sous le titre de la page Decks (rendus par le serveur). */
export async function DecksTabs({ current }: { current: "mine" | "meta" }) {
  const t = await getTranslations("decks");
  const tabs = [
    { key: "mine", href: "/decks", label: t("tabMine") },
    { key: "meta", href: "/decks/meta", label: t("tabMeta") },
  ] as const;
  return (
    <nav className="flex gap-1 border-b border-line" aria-label={t("title")}>
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === current ? "page" : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold transition ${
            tab.key === current ? "border-yellow text-yellow" : "border-transparent text-muted hover:text-foreground"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
