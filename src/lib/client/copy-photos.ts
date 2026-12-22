export type CopiedPhoto = { status: "ok"; file: File } | { status: "unavailable"; name: string; reason: string };

/**
 * Copie en mémoire les photos choisies, à faire tout de suite : le navigateur refuse de lire un fichier que le
 * téléphone a touché depuis le choix (galerie, synchronisation), et l'analyse peut commencer bien plus tard.
 */
export function copyPhotos(files: File[]): Promise<CopiedPhoto[]> {
  return Promise.all(
    files.map(async (file): Promise<CopiedPhoto> => {
      try {
        return { status: "ok", file: new File([await file.arrayBuffer()], file.name, { type: file.type }) };
      } catch (error) {
        // Remontée au suivi des erreurs ; les autres photos continuent.
        reportError(error);
        return { status: "unavailable", name: file.name, reason: error instanceof Error ? `${error.name} : ${error.message}` : String(error) };
      }
    }),
  );
}
