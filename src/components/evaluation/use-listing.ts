import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { Announced } from "@/lib/card-recognition/select-printings";
import { isAbort } from "@/lib/client/api";
import { announceEvaluation, readWithExtension, receiveExtensionListing } from "@/lib/client/extension-listing";
import { type DownloadedListing, downloadListing, isUnreadableListing } from "@/lib/client/listing-photos";
import { takeSharedPhotos } from "@/lib/client/shared-listing";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";

/** Photos d'un même lot. `source` : identifiant de l'annonce ; `announced` : ce que son titre dit du tirage. */
export type Lot = { source: string; announced: Announced | null };

/** `extension` : l'extension de navigateur pourrait lire cette annonce. */
type ListingState = { status: "idle" } | { status: "loading" } | { status: "error"; message: string; extension: boolean };

/** Lecture par le serveur, sinon par l'extension si elle est installée. */
async function readLink(link: string, signal: AbortSignal): Promise<DownloadedListing> {
  try {
    return await downloadListing(link, signal);
  } catch (error) {
    const listing = isUnreadableListing(error) ? await readWithExtension(link, signal) : null;
    if (!listing) throw error;
    return listing;
  }
}

/**
 * Photos d'une annonce, récupérées depuis son lien, envoyées par l'extension de navigateur ou partagées depuis une
 * autre application, puis données à `analyse`.
 * `ready` : la page peut analyser des photos.
 */
export function useListing(analyse: (files: File[], listing: Lot) => Promise<void>, ready: boolean) {
  const t = useTranslations("evaluation");
  const errorMessage = useApiErrorMessage();
  const [state, setState] = useState<ListingState>({ status: "idle" });
  /** Photos que les sites n'ont pas données : le prix du lot reste provisoire. */
  const [lost, setLost] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      abortRef.current = null;
    },
    [],
  );

  /** Vrai si au moins une photo est arrivée ; `messages` : aucune photo, ou échec sans message du serveur. */
  async function load(
    download: (signal: AbortSignal) => Promise<DownloadedListing>,
    messages = { empty: t("listingNoPhoto"), failed: t("listingFailed") },
  ): Promise<boolean> {
    const controller = (abortRef.current ??= new AbortController());
    setState({ status: "loading" });
    try {
      const listing = await download(controller.signal);
      if (listing.files.length === 0) {
        setState({ status: "error", message: messages.empty, extension: false });
        return false;
      }
      setLost((current) => current + listing.lost);
      setState({ status: "idle" });
      void analyse(listing.files, { source: crypto.randomUUID(), announced: listing.announced });
      return true;
    } catch (error) {
      if (!isAbort(error)) setState({ status: "error", message: errorMessage(error, messages.failed), extension: isUnreadableListing(error) });
      return false;
    }
  }

  const receive = useEffectEvent(() => void load(receiveExtensionListing));

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    announceEvaluation(() => receive(), controller.signal);
    return () => controller.abort();
  }, [ready]);

  function loadShared() {
    return load(async () => ({ files: await takeSharedPhotos(), lost: 0, announced: null }), { empty: t("sharedLost"), failed: t("sharedLost") });
  }

  function reset() {
    setLost(0);
    setState({ status: "idle" });
  }

  return { state, lost, loadLink: (link: string) => load((signal) => readLink(link, signal)), loadShared, reset };
}
