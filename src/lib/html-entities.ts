/** Texte d'une page HTML : entités courantes remplacées par leur caractère. */
export const decodeEntities = (value: string) =>
  value
    .replace(/&#0*39;|&#x0*27;|&apos;/gi, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
