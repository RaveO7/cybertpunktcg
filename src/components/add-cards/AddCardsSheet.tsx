"use client";

import { useRef, useState, type ComponentProps } from "react";
import { useTranslations } from "next-intl";
import { leaveModalByNavigation, useModal } from "@/components/use-modal";
import { Link, useRouter } from "@/i18n/navigation";
import { EVALUATION_PATH } from "@/lib/listing/extension-messages";
import { ALL_SETS_ID } from "@/lib/reference-data";

// « collection: all » : la recherche ignore le filtre de possession par défaut du compte.
const OPTIONS = [
  { key: "photo", href: EVALUATION_PATH },
  { key: "listing", href: { pathname: EVALUATION_PATH, query: { annonce: "1" } } },
  { key: "sealed", href: { pathname: "/cards", query: { set: "sealed-boosters", collection: "all" } } },
  { key: "file", href: { pathname: "/parametres/[section]", params: { section: "donnees" } } },
] as const satisfies readonly { key: string; href: ComponentProps<typeof Link>["href"] }[];

export function AddCardsSheet({ onClose }: { onClose: () => void }) {
  const t = useTranslations("cards.add");
  const router = useRouter();
  const overlayRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  // Focus sur la feuille elle-même : un champ focalisé ouvrirait le clavier du téléphone.
  useModal(overlayRef, { onClose, initialFocus: dialogRef });

  function leave() {
    leaveModalByNavigation();
    onClose();
  }

  function search(event: React.FormEvent) {
    event.preventDefault();
    leave();
    router.replace({ pathname: "/cards", query: { set: ALL_SETS_ID, collection: "all", q: query.trim() } });
  }

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-cards-title"
        className="pb-safe scrollbar-hud max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain border-t border-yellow/60 bg-panel px-4 pt-4 outline-none sm:border"
      >
        <h2 id="add-cards-title" className="text-xl font-bold">
          {t("title")}
        </h2>
        <form onSubmit={search} className="mt-4">
          <label htmlFor="add-cards-search" className="text-sm font-semibold">
            {t("search")}
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              id="add-cards-search"
              type="search"
              enterKeyHint="search"
              required
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("searchPlaceholder")}
              className="h-12 min-w-0 flex-1 border border-line-field bg-background px-3 text-base outline-none focus:border-cyan"
            />
            <button type="submit" className="h-12 shrink-0 bg-yellow px-4 text-sm font-semibold text-black hover:brightness-110">
              {t("searchSubmit")}
            </button>
          </div>
        </form>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {OPTIONS.map(({ key, href }) => (
            <li key={key}>
              <Link href={href} replace onClick={leave} className="flex min-h-14 items-center gap-3 py-2 hover:text-cyan">
                <span className="min-w-0 flex-1">
                  <span className="block text-base">{t(key)}</span>
                  <span className="block text-sm text-muted">{t(`${key}Hint`)}</span>
                </span>
                <span aria-hidden="true" className="text-muted">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onClose} className="my-4 h-12 w-full border border-line text-sm text-muted hover:border-cyan hover:text-foreground">
          {t("close")}
        </button>
      </div>
    </div>
  );
}
