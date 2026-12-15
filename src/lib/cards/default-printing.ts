import { hasOwnImage } from "@/lib/card-image";
import { BETA_SET_CODE, FRENCH_SOURCE_SET_CODE, MAIN_SET_CODE } from "@/lib/reference-data";
import type { CollectionItemDTO, PrintingDTO } from "@/lib/types";

export type PrintingLanguage = "en" | "fr";
export type PrintingEdition = "beta" | "retail";
/** Tirage voulu pour une carte d'un deck : langue et édition (le français n'existe qu'en Retail). */
export type PrintingChoice = { language: PrintingLanguage; edition: PrintingEdition };

/** Langue des cartes montrées pour une langue d'interface : seuls l'anglais et le français sont imprimés. */
export function cardLanguage(locale: string): PrintingLanguage {
  return locale === "fr" ? "fr" : "en";
}

/** Visuel d'une carte : un tirage avec image dans la langue voulue, sinon en anglais, sinon le premier avec image. */
export function previewPrinting<T extends { imagePath: string | null; language: string }>(printings: T[], language: PrintingLanguage) {
  const pictured = printings.filter((printing) => hasOwnImage(printing.imagePath));
  return (
    pictured.find((printing) => printing.language === language) ?? pictured.find((printing) => printing.language === "en") ?? pictured[0]
  );
}

/**
 * Langue de la collection : celle de la majorité des exemplaires possédés ; collection vide, celle de l'app.
 */
export function preferredLanguage(items: CollectionItemDTO[], printings: PrintingDTO[], locale: string): PrintingLanguage {
  const languageOf = new Map(printings.map((printing) => [printing.id, printing.language]));
  let french = 0;
  let other = 0;
  for (const item of items) {
    const language = languageOf.get(item.printingId);
    if (language === "fr") french += item.quantity;
    else if (language) other += item.quantity;
  }
  if (french + other === 0) return cardLanguage(locale);
  return french > other ? "fr" : "en";
}

/**
 * Choix par défaut : un starter deck se lit en Beta (sa première édition), tout autre deck en Retail.
 */
export function defaultChoice(language: PrintingLanguage, starterSet: string | undefined): PrintingChoice {
  return { language, edition: starterSet ? "beta" : "retail" };
}

/**
 * Tirage d'une carte pour un choix donné. Starter deck (`starterSet` = son set Retail anglais) : d'abord le
 * tirage du starter deck, puis celui du set principal ; sinon le set principal. À défaut, un tirage de la
 * langue voulue, puis le premier.
 */
export function pickPrinting(printings: PrintingDTO[], choice: PrintingChoice, starterSet?: string): PrintingDTO | undefined {
  const starterBeta = starterSet?.replace("retail", "beta");
  const english =
    choice.edition === "beta"
      ? [starterBeta, BETA_SET_CODE, starterSet, MAIN_SET_CODE]
      : [starterSet, MAIN_SET_CODE, starterBeta, BETA_SET_CODE];
  const order = choice.language === "fr" ? [starterSet && `${starterSet}-fr`, FRENCH_SOURCE_SET_CODE, ...english] : english;
  for (const setCode of order) {
    const found = setCode ? printings.find((printing) => printing.setCode === setCode) : undefined;
    if (found) return found;
  }
  return printings.find((printing) => printing.language === choice.language) ?? printings[0];
}
