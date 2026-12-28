import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { takeSharedListing } from "@/lib/client/shared-listing";
import { findLink } from "@/lib/listing/find-link";
import { EXTENSION_HELP_ID, openExtensionHelp } from "./ExtensionHelp";
import type { useListing } from "./use-listing";

type Props = {
  listing: ReturnType<typeof useListing>;
  /** La page peut analyser des photos. */
  ready: boolean;
  busy: boolean;
};

/**
 * Lien d'une annonce (Leboncoin, Vinted, eBay…) : ses photos sont récupérées puis analysées. Partagé depuis une autre
 * application, il est rempli et envoyé tout seul.
 */
export function ListingForm({ listing, ready, busy }: Props) {
  const t = useTranslations("evaluation");
  const [link, setLink] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const { state } = listing;

  async function submit(address: string) {
    if (await listing.loadLink(address)) setLink("");
  }

  const submitShared = useEffectEvent(() => {
    const { link: shared, photos } = takeSharedListing();
    if (shared) setLink(shared);
    // Photos et lien ensemble : les photos suffisent, demander aussi le lien compterait les cartes deux fois.
    if (photos) void listing.loadShared();
    else if (shared) void submit(shared);
  });

  // « Coller le lien d'une annonce » du menu Ajouter : le champ est prêt à recevoir le lien.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("annonce")) inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!ready) return;
    // Après le montage : en développement, React démonte puis remonte la page, ce qui annulerait la demande.
    const timer = setTimeout(() => submitShared());
    return () => clearTimeout(timer);
  }, [ready]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit(link);
      }}
      className="flex flex-col gap-2"
    >
      <label htmlFor="listing-link" className="text-sm font-semibold">
        {t("listingLabel")}
      </label>
      <div className="flex gap-3">
        {/* Pas de type « url » : le texte copié depuis une application entoure le lien d'une phrase, retirée ici. */}
        <input
          ref={inputRef}
          id="listing-link"
          inputMode="url"
          autoComplete="off"
          required
          maxLength={4000}
          value={link}
          onChange={(event) => setLink(findLink(event.target.value) ?? event.target.value)}
          placeholder={t("listingPlaceholder")}
          aria-describedby="listing-hint"
          className="h-12 min-w-0 flex-1 border border-line bg-panel px-3 text-base"
        />
        <button
          type="submit"
          disabled={!ready || busy}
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
        <div role="alert" className="border border-danger/50 p-3 text-sm text-danger">
          <p>{state.message}</p>
          {state.extension ? (
            <a href={`#${EXTENSION_HELP_ID}`} className="mt-2 inline-block text-cyan underline" onClick={openExtensionHelp}>
              {t("listingExtension")}
            </a>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
