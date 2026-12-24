/** Premier lien d'un texte ; le partage d'une application l'entoure d'une phrase (« J'ai trouvé une annonce… https://… »). */
export function findLink(text: string): string | null {
  return /https?:\/\/[^\s<>"]+/i.exec(text)?.[0] ?? null;
}
