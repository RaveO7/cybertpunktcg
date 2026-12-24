// Compresse un dossier en une archive .zip dont les fichiers sont à la racine (pas de dossier parent dans l'archive) :
// une fois décompressée, Chrome charge le dossier obtenu tel quel (« Charger l'extension non empaquetée »).
import AdmZip from "adm-zip";

export function zipDirectory(sourceDir: string, outFile: string): void {
  const zip = new AdmZip();
  zip.addLocalFolder(sourceDir);
  zip.writeZip(outFile);
}
