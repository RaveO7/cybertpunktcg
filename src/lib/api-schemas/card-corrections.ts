import { z } from "zod";

/** Carte corrigée sur la page Évaluation (src/lib/client/card-corrections.ts). */
export const cardCorrectionSchema = z.object({
  /** Identifiant de la carte dans la page : « uuid » ou « uuid:rang ». */
  id: z.string().regex(/^[0-9a-f-]{36}(:\d{1,4})?$/),
  foundPrintingId: z.string().max(100).nullable(),
  correctPrintingId: z.string().max(100),
  /** JPEG en base64 (« /9j/ » : ses trois premiers octets) ; un morceau de photo pèse quelques dizaines de Ko. */
  crop: z.base64().startsWith("/9j/").max(400_000),
});
