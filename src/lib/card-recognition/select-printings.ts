// Des images reconnues aux tirages du catalogue : choisit le tirage le plus probable de chaque carte d'un lot.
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

type Candidate = { printing: PrintingDTO; similarity: number; likelihood: number };

/** Ressemblance à partir de laquelle la photo ne départage plus deux tirages, tampon et numéro mis à part. */
const CLOSE_MATCH = 0.85;
/** Même limite pour le tampon et le numéro : un tirage dix fois moins probable est écarté. */
const CLOSE_EVIDENCE = Math.log(10);
/** Part des cartes d'une même langue à partir de laquelle le lot est supposé tout entier dans cette langue. */
const LOT_LANGUAGE_SHARE = 0.6;
/** Passes pour estimer les extensions du lot ; au-delà, les parts ne bougent plus. */
const LOT_SETS_PASSES = 20;

/** À image égale, le tirage le plus courant d'abord : extension principale, autres Retail, Beta, puis promos et tournois. */
function setRank({ setCode }: PrintingDTO): number {
  if (setCode === MAIN_SET_CODE || setCode === FRENCH_SOURCE_SET_CODE) return 0;
  if (setCode.includes("retail")) return 1;
  return setCode.includes("beta") ? 2 : 3;
}

/** Part d'une extension avant d'avoir vu le lot. Dix fois moins par rang : sans autre indice, le tirage courant l'emporte. */
const usualShare = (printing: PrintingDTO) => 10 ** -setRank(printing);

function lotLanguage(languages: string[]): string | undefined {
  return [...new Set(languages)].find(
    (language) => languages.filter((other) => other === language).length >= LOT_LANGUAGE_SHARE * languages.length,
  );
}

/** Vraisemblance d'un tirage : les deux limites ci-dessus y pèsent autant l'une que l'autre. */
const likelihood = ({ similarity, evidence = 0 }: CardMatch) => evidence + (CLOSE_EVIDENCE * Math.log(similarity)) / -Math.log(CLOSE_MATCH);

/**
 * Part de chaque extension dans le lot. Chaque carte se répartit entre ses tirages possibles d'après la photo et les
 * parts déjà estimées, puis les parts sont recalculées : les cartes bien lues renseignent sur celles qui le sont mal.
 * La part donnée pour un tirage ne compte que les autres cartes : une carte, même en plusieurs exemplaires, ne se
 * confirme pas elle-même.
 */
function lotSets(cards: Candidate[][]): (printing: PrintingDTO) => number {
  /** Par extension, ce que chaque carte y apporte. */
  let shares: Map<string, Map<string, number>> | null = null;
  const share = (printing: PrintingDTO) => {
    if (!shares) return 1;
    const others = [...(shares.get(printing.setCode) ?? [])].filter(([cardId]) => cardId !== printing.cardId);
    return others.reduce((sum, [, part]) => sum + part, usualShare(printing));
  };
  for (let pass = 0; pass < LOT_SETS_PASSES; pass++) {
    const next = new Map<string, Map<string, number>>();
    for (const candidates of cards) {
      const best = Math.max(...candidates.map((candidate) => candidate.likelihood));
      const weights = candidates.map((candidate) => share(candidate.printing) * Math.exp(candidate.likelihood - best));
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      candidates.forEach(({ printing: { setCode, cardId } }, i) => {
        const parts = next.get(setCode) ?? new Map<string, number>();
        next.set(setCode, parts.set(cardId, (parts.get(cardId) ?? 0) + weights[i] / total));
      });
    }
    shares = next;
  }
  return share;
}

/** `cards` : cartes du lot entier, toutes photos comprises ; les images hors catalogue sont ignorées. */
export function selectPrintings<Card extends DetectedCard>(cards: Card[], printings: PrintingDTO[]): SelectedPrinting<Card>[] {
  const byImage = new Map(printings.map((printing) => [printing.imagePath?.split("/").pop(), printing]));
  const known = cards.flatMap((card) => {
    const matches = card.matches.flatMap((match): Candidate[] => {
      const printing = byImage.get(match.image);
      return printing ? [{ printing, similarity: match.similarity, likelihood: likelihood(match) }] : [];
    });
    if (matches.length === 0) return [];
    // Éditions à égalité (dessin seul reconnu) : la carte ne dit rien de la langue du lot.
    const telling = matches.length === 1 || matches[1].similarity < matches[0].similarity;
    return [{ card, telling, language: matches[0].printing.language, sameCard: matches.filter(({ printing }) => printing.cardId === matches[0].printing.cardId) }];
  });
  const language = lotLanguage(known.filter(({ telling }) => telling).map((entry) => entry.language));
  const share = lotSets(known.map(({ sameCard }) => sameCard));
  const score = (candidate: Candidate) => candidate.likelihood + Math.log(share(candidate.printing));

  return known.map(({ card, sameCard }) => {
    const best = Math.max(...sameCard.map((match) => match.likelihood));
    const close = sameCard.filter((match) => match.likelihood >= best - CLOSE_EVIDENCE);
    const sameLanguage = close.filter(({ printing }) => printing.language === language);
    const [{ printing }] = (sameLanguage.length > 0 ? sameLanguage : close).sort((a, b) => score(b) - score(a));
    return {
      card,
      printing,
      uncertain: close.some((other) => marketAmount(other.printing) !== marketAmount(printing)),
      lookalikes: new Set(close.map((other) => other.printing.id)),
    };
  });
}
