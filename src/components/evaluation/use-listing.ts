import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { Edition } from "@/lib/card-recognition/select-printings";
import { isAbort } from "@/lib/client/api";
import { announceEvaluation, receiveExtensionListing } from "@/lib/client/extension-listing";
import { type DownloadedListing, downloadListing } from "@/lib/client/listing-photos";
import { takeSharedPhotos } from "@/lib/client/shared-listing";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";

/** Photos d'un même lot. `source` : identifiant de l'annonce ; `edition` : celle que son titre annonce. */
export type Lot = { source: string; edition: Edition | null };

type ListingState = { status: "idle" } | { status: "loading" } | { status: "error"; message: string };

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
        setState({ status: "error", message: messages.empty });
        return false;
      }
      setLost((current) => current + listing.lost);
      setState({ status: "idle" });
      void analyse(listing.files, { source: crypto.randomUUID(), edition: listing.edition });
      return true;
    } catch (error) {
      if (!isAbort(error)) setState({ status: "error", message: errorMessage(error, messages.failed) });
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
    return load(async () => ({ files: await takeSharedPhotos(), lost: 0, edition: null }), { empty: t("sharedLost"), failed: t("sharedLost") });
  }

  function reset() {
    setLost(0);
    setState({ status: "idle" });
  }

  return { state, lost, loadLink: (link: string) => load((signal) => downloadListing(link, signal)), loadShared, reset };
}
