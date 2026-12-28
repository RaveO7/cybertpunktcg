// Sites d'annonces pris en charge : seule liste, dont dérivent les autorisations du manifeste (manifest.ts).
type ListingSite = {
  host: RegExp;
  /** Page d'une annonce, et non recherche ou accueil. */
  path: RegExp;
  /** Serveurs de ses photos, sous-domaines compris. */
  photoDomain: string;
};

const SITES: readonly ListingSite[] = [
  { host: /^(www\.)?leboncoin\.fr$/, path: /^\/ad\//, photoDomain: "leboncoin.fr" },
  { host: /^(www\.)?vinted\.(com|[a-z]{2}|co\.uk)$/, path: /^\/items\/\d+/, photoDomain: "vinted.net" },
  { host: /^([a-z]+\.)*ebay\.(com|[a-z]{2}|com?\.[a-z]{2})$/, path: /^\/itm\//, photoDomain: "ebayimg.com" },
];

export const PHOTO_PERMISSIONS = SITES.map(({ photoDomain }) => `https://*.${photoDomain}/*`);

export function isListingPage(url: URL): boolean {
  return url.protocol === "https:" && SITES.some(({ host, path }) => host.test(url.hostname) && path.test(url.pathname));
}

/** Annonce que l'extension peut ouvrir et lire sans clic : ses autorisations de photos couvrent aussi le site (Leboncoin). */
export function isReadableLink(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const url = new URL(address);
  return isListingPage(url) && SITES.some(({ photoDomain }) => `.${url.hostname}`.endsWith(`.${photoDomain}`));
}

/** Seules adresses que l'extension télécharge : jamais une adresse quelconque donnée par une page. */
export function isPhotoUrl(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname } = new URL(address);
  return protocol === "https:" && SITES.some(({ photoDomain }) => hostname.endsWith(`.${photoDomain}`));
}
