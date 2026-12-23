import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { isAbort } from "@/lib/client/api";
import { downloadListing } from "@/lib/client/listing-photos";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";

type ListingState = { status: "idle" } | { status: "loading" } | { status: "error"; message: string };

/** Photos d'une annonce, récupérées depuis son lien puis données à `analyse`. */
export function useListing(analyse: (files: File[], listing: string) => Promise<void>) {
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

  /** Vrai si au moins une photo est arrivée. */
  async function load(link: string): Promise<boolean> {
    const controller = (abortRef.current ??= new AbortController());
    setState({ status: "loading" });
    try {
      const listing = await downloadListing(link, controller.signal);
      if (listing.files.length === 0) {
        setState({ status: "error", message: t("listingNoPhoto") });
        return false;
      }
      setLost((current) => current + listing.lost);
      setState({ status: "idle" });
      void analyse(listing.files, crypto.randomUUID());
      return true;
    } catch (error) {
      if (!isAbort(error)) setState({ status: "error", message: errorMessage(error, t("listingFailed")) });
      return false;
    }
  }

  function reset() {
    setLost(0);
    setState({ status: "idle" });
  }

  return { state, lost, load, reset };
}
