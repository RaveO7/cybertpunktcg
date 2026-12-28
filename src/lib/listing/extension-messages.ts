// Messages (window.postMessage) entre la page Évaluation et l'extension de navigateur (extension/), qui y dépose
// les photos d'une annonce. Une extension installée peut être plus ancienne que le site : ne pas renommer.
import type { AppPathname } from "@/i18n/routing";
import type { Parsed } from "@/lib/client/api";

export const EVALUATION_PATH = "/parametres/evaluation" satisfies AppPathname;

/** Page → extension : prête à recevoir une annonce. */
export const READY_MESSAGE = "cptcg:evaluation-ready";

/** Page → extension : annonce que le serveur n'a pas pu lire, à ouvrir dans le navigateur du membre. */
export const LINK_MESSAGE = "cptcg:listing-link";

export type ListingPhoto = Parsed<"listingPhotoSchema">;

/**
 * Extension → page. `photos` : dans l'ordre de l'annonce, null pour celles que le site n'a pas données.
 * `listing-reading` puis `listing-photos` ou `listing-failed` : suite d'un lien envoyé par la page.
 */
export type ExtensionMessage = { type: "cptcg:listing-loading" | "cptcg:listing-reading" | "cptcg:listing-failed" } | ({ type: "cptcg:listing-photos" } & Parsed<"extensionListingSchema">);
