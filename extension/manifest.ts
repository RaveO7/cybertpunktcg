import { PHOTO_PERMISSIONS } from "./src/sites";

/** Taille en pixels de chaque icône, écrite par scripts/build-extension.ts. */
export const ICON_SIZES = [16, 32, 48, 128] as const;

const icons = Object.fromEntries(ICON_SIZES.map((size) => [size, `icon-${size}.png`]));

/** `site` : origine du site qui reçoit les photos (production, ou serveur local pour un essai). */
export function buildManifest(site: string): chrome.runtime.ManifestV3 {
  return {
    manifest_version: 3,
    name: "__MSG_name__",
    description: "__MSG_description__",
    version: "1.1.0",
    default_locale: "fr",
    // Aussi la cible de compilation de scripts/build-extension.ts.
    minimum_chrome_version: "120",
    icons,
    action: { default_title: "__MSG_name__", default_popup: "popup.html", default_icon: icons },
    background: { service_worker: "background.js" },
    // activeTab : annonce ouverte par le membre, lue au clic sur l'extension. L'accès permanent se limite aux serveurs
    // de photos ; il couvre aussi le site Leboncoin, où l'extension ouvre les liens collés dans l'Évaluation.
    permissions: ["activeTab", "scripting", "storage"],
    host_permissions: PHOTO_PERMISSIONS,
    // Tout le site : une connexion peut passer par une autre page avant d'arriver sur l'Évaluation.
    content_scripts: [{ matches: [`${site}/*`], js: ["content.js"], run_at: "document_start" }],
  };
}
