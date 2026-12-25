// Des images reconnues aux tirages du catalogue : choisit le tirage le plus probable de chaque carte.
import { marketAmount } from "@/lib/cards/sort";
import { FRENCH_SOURCE_SET_CODE, MAIN_SET_CODE } from "@/lib/reference-data";
import type { PrintingDTO } from "@/lib/types";
import type { CardMatch, DetectedCard } from "./recognize";

export type SelectedPrinting<Card extends DetectedCard> = {
  card: Card;
  printing: PrintingDTO;
  /** Un autre tirage se ressemble autant sur la photo et n'a pas le même prix : à vérifier à l'œil. */
  uncertain: boolean;
  /** Tirages de la même carte que la photo ne départage pas, celui choisi compris. */
  lookalikes: ReadonlySet<string>;
};

/** Ressemblance à partir de laquelle la photo ne départage plus deux tirages, tampon et numéro mis à part. */
const CLOSE_MATCH = 0.85;
/** Même limite pour le tampon et le numéro : un tirage dix fois moins probable est écarté. */
const CLOSE_EVIDENCE = Math.log(10);
/** Part des cartes d'une même langue à partir de laquelle le lot est supposé tout entier dans cette langue. */
const LOT_LANGUAGE_SHARE = 0.6;

/** À image égale, le tirage le plus courant d'abord : extension principale, autres Retail, Beta, puis promos et tournois. */
function setRank({ setCode }: PrintingDTO): number {
  if (setCode === MAIN_SET_CODE || setCode === FRENCH_SOURCE_SET_CODE) return 0;
  if (setCode.includes("retail")) return 1;
  return setCode.includes("beta") ? 2 : 3;
}

function lotLanguage(languages: string[]): string | undefined {
  return [...new Set(languages)].find(
    (language) => languages.filter((other) => other === language).length >= LOT_LANGUAGE_SHARE * languages.length,
  );
}

/** Vraisemblance d'un tirage : les deux limites ci-dessus y pèsent autant l'une que l'autre. */
const likelihood = ({ similarity, evidence = 0 }: CardMatch) => evidence + (CLOSE_EVIDENCE * Math.log(similarity)) / -Math.log(CLOSE_MATCH);

export function selectPrintings<Card extends DetectedCard>(cards: Card[], printings: PrintingDTO[]): SelectedPrinting<Card>[] {
  const byImage = new Map(printings.map((printing) => [printing.imagePath?.split("/").pop(), printing]));
  const known = cards.flatMap((card) => {
    const matches = card.matches.flatMap((match) => {
      const printing = byImage.get(match.image);
      return printing ? [{ printing, similarity: match.similarity, likelihood: likelihood(match) }] : [];
    });
    return matches.length > 0 ? [{ card, matches }] : [];
  });
  // Éditions à égalité (dessin seul reconnu) : la carte ne dit rien de la langue du lot.
  const telling = known.filter(({ matches: [best, second] }) => !second || second.similarity < best.similarity);
  const language = lotLanguage(telling.map(({ matches }) => matches[0].printing.language));

  return known.map(({ card, matches }) => {
    const sameCard = matches.filter(({ printing }) => printing.cardId === matches[0].printing.cardId);
    const best = Math.max(...sameCard.map((match) => match.likelihood));
    const close = sameCard
      .filter((match) => match.likelihood >= best - CLOSE_EVIDENCE)
      .map(({ printing }) => printing);
    const sameLanguage = close.filter((printing) => printing.language === language);
    const [printing] = (sameLanguage.length > 0 ? sameLanguage : close).sort((a, b) => setRank(a) - setRank(b));
    return { card, printing, uncertain: close.some((other) => marketAmount(other) !== marketAmount(printing)), lookalikes: new Set(close.map(({ id }) => id)) };
  });
}
