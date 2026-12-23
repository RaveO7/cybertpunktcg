import { useState } from "react";
import { useTranslations } from "next-intl";
import type { useListing } from "./use-listing";

/** Lien d'une annonce (Leboncoin, Vinted, eBay…) : ses photos sont récupérées puis analysées. */
export function ListingForm({ listing, disabled }: { listing: ReturnType<typeof useListing>; disabled: boolean }) {
  const t = useTranslations("evaluation");
  const [link, setLink] = useState("");
  const { state } = listing;

  async function submit() {
    if (await listing.loadLink(link)) setLink("");
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-2"
    >
      <label htmlFor="listing-link" className="text-sm font-semibold">
        {t("listingLabel")}
      </label>
      <div className="flex gap-3">
        {/* Pas de type « url » : le partage d'une application colle le lien au milieu d'un texte. */}
        <input
          id="listing-link"
          inputMode="url"
          autoComplete="off"
          required
          maxLength={4000}
          value={link}
          onChange={(event) => setLink(event.target.value)}
          placeholder={t("listingPlaceholder")}
          aria-describedby="listing-hint"
          className="h-12 min-w-0 flex-1 border border-line bg-panel px-3 text-base"
        />
        <button
          type="submit"
          disabled={disabled}
          className="h-12 shrink-0 border border-cyan px-4 text-sm font-semibold text-cyan hover:bg-cyan/10 disabled:opacity-60"
        >
          {t("listingSubmit")}
        </button>
      </div>
      <p id="listing-hint" className="text-xs text-muted">
        {t("listingHint")}
      </p>
      {state.status === "loading" ? (
        <p role="status" className="text-sm text-cyan">
          {t("listingLoading")}
        </p>
      ) : null}
      {state.status === "error" ? (
        <p role="alert" className="border border-danger/50 p-3 text-sm text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
