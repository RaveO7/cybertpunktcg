export type CopiedPhoto = { status: "ok"; file: File } | { status: "unavailable"; name: string; reason: string };

/** Attentes avant les essais suivants : le téléphone peut être en train d'écrire ou de télécharger la photo. */
const RETRY_DELAYS_MS = [500, 1500];

/**
 * Lecture par un formulaire en mémoire (rien n'est envoyé) : Chrome n'y compare pas la date du fichier à celle du
 * choix, seule raison de son refus quand la galerie a touché une photo pourtant intacte. Ne pas lire `file.size`
 * avant : la date serait alors comparée ici aussi.
 */
async function readThroughForm(file: File): Promise<ArrayBuffer> {
  const form = new FormData();
  form.append("photo", file);
  const copy = (await new Response(form).formData()).get("photo");
  if (!(copy instanceof File)) throw new Error("Photo absente du formulaire.");
  return copy.arrayBuffer();
}

async function readPhoto(file: File): Promise<ArrayBuffer> {
  try {
    return await file.arrayBuffer();
  } catch (refusal) {
    try {
      return await readThroughForm(file);
    } catch {
      // Le premier refus dit la vraie cause ; celui du formulaire n'est qu'un « Failed to fetch ».
      throw refusal;
    }
  }
}

async function readWithRetries(file: File): Promise<ArrayBuffer> {
  for (const delay of RETRY_DELAYS_MS) {
    try {
      return await readPhoto(file);
    } catch {
      // Refus peut-être passager : seul celui du dernier essai est signalé.
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return readPhoto(file);
}

/**
 * Copie en mémoire les photos choisies, à faire tout de suite : le navigateur refuse de lire un fichier que le
 * téléphone a touché depuis le choix (galerie, synchronisation), et l'analyse peut commencer bien plus tard.
 */
export function copyPhotos(files: File[]): Promise<CopiedPhoto[]> {
  return Promise.all(
    files.map(async (file): Promise<CopiedPhoto> => {
      try {
        return { status: "ok", file: new File([await readWithRetries(file)], file.name, { type: file.type }) };
      } catch (error) {
        // Remontée au suivi des erreurs ; les autres photos continuent.
        reportError(error);
        return { status: "unavailable", name: file.name, reason: error instanceof Error ? `${error.name} : ${error.message}` : String(error) };
      }
    }),
  );
}
