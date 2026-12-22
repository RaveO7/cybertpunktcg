import type { PrintingDTO } from "@/lib/types";

/** Langue, numéro et extension : ce qui distingue deux tirages d'une même carte. */
export const printingLabel = (printing: PrintingDTO) => `${printing.language.toUpperCase()} · #${printing.collectorNumber} · ${printing.setName}`;
