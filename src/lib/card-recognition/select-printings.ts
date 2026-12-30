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

/** Édition annoncée par le vendeur ; nom retrouvé dans le code de ses extensions. */
export type Edition = "alpha" | "beta" | "retail";

/** Famille de produit qui partage le dessin d'une carte sans en être le tirage courant (préfixe de son code de set). */
export type SpecialFamily = "boxtoppers" | "prerelease";

/**
 * Ce que le titre de l'annonce dit du tirage : son édition, et — s'il la nomme — la famille de produit (box topper,
 * avant-première) qui partage le dessin d'une carte. Les deux peuvent manquer (le titre n'en dit rien).
 */
export type Announced = { edition: Edition | null; family: SpecialFamily | null };

type Candidate = { printing: PrintingDTO; likelihood: number };

/** Ressemblance à partir de laquelle la photo ne départage plus deux tirages, tampon et numéro mis à part. */
const CLOSE_MATCH = 0.85;
/** Même limite pour le tampon et le numéro : un tirage dix fois moins probable est écarté. */
const CLOSE_EVIDENCE = Math.log(10);
/**
 * Poids de l'édition annoncée : de quoi trancher quand la photo ne dit rien (montage, numéro illisible), mais moins
 * qu'un tampon ou un numéro bien lu, qui donne un écart de 4 à 5.
 */
const ANNOUNCED_WEIGHT = Math.log(30);
/** Tampon et numéro illisibles : en dessous, même le tirage qui leur convient le mieux n'y correspond pas. */
const ILLEGIBLE = Math.log(0.03);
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

/** Préfixes des familles qui partagent le dessin d'une carte sans en être le tirage courant. */
const SPECIAL_FAMILY = /^(prerelease|boxtoppers)/;

/**
 * Tirage conforme à ce que le titre annonce : bonne édition, et bonne famille — celle que le titre nomme (box topper,
 * avant-première) s'il en cite une, l'extension normale sinon. Ainsi un simple « beta » ne tire jamais une carte vers
 * son box topper ; mais quand le vendeur écrit « box topper beta », l'édition départage bien les deux box toppers.
 */
function matchesAnnounced({ setCode }: PrintingDTO, { edition, family }: Announced): boolean {
  if (!edition && !family) return false;
  if (edition && !setCode.includes(edition)) return false;
  return family ? setCode.startsWith(family) : !SPECIAL_FAMILY.test(setCode);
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

/**
 * `cards` : cartes du lot entier, toutes photos comprises ; les images hors catalogue sont ignorées.
 * `announced` : édition donnée par le titre de l'annonce.
 */
export function selectPrintings<Card extends DetectedCard>(
  cards: Card[],
  printings: PrintingDTO[],
  announced: Announced | null,
): SelectedPrinting<Card>[] {
  const byImage = new Map(printings.map((printing) => [printing.imagePath?.split("/").pop(), printing]));
  const known = cards.flatMap((card) => {
    const found = card.matches.flatMap((match) => {
      const printing = byImage.get(match.image);
      return printing ? [{ match, printing }] : [];
    });
    if (found.length === 0) return [];
    const [first, second] = found;
    // Éditions à égalité (dessin seul reconnu) : la carte ne dit rien de la langue du lot.
    const telling = !second || second.match.similarity < first.match.similarity;
    const sameCard = found.filter(({ printing }) => printing.cardId === first.printing.cardId);
    const legible = sameCard.some(({ match: { evidence = 0 } }) => evidence >= ILLEGIBLE);
    const candidates = sameCard.map(({ match, printing }): Candidate => ({
      printing,
      likelihood:
        likelihood(legible ? match : { ...match, evidence: 0 }) + (announced && matchesAnnounced(printing, announced) ? ANNOUNCED_WEIGHT : 0),
    }));
    return [{ card, telling, legible, language: first.printing.language, sameCard: candidates }];
  });
  const language = lotLanguage(known.filter(({ telling }) => telling).map((entry) => entry.language));
  const share = lotSets(known.map(({ sameCard }) => sameCard));
  const score = (candidate: Candidate) => candidate.likelihood + Math.log(share(candidate.printing));

  return known.map(({ card, legible, sameCard }) => {
    const best = Math.max(...sameCard.map((match) => match.likelihood));
    const close = sameCard.filter((match) => match.likelihood >= best - CLOSE_EVIDENCE);
    // Rien de lisible : la ressemblance seule n'écarte aucun tirage, le reste du lot peut encore le désigner.
    const possible = legible ? close : sameCard;
    const sameLanguage = possible.filter((match) => match.printing.language === language);
    const [chosen] = (sameLanguage.length > 0 ? sameLanguage : possible).sort((a, b) => score(b) - score(a));
    const { printing } = chosen;
    const lookalikes = [chosen, ...close];
    return {
      card,
      printing,
      uncertain: lookalikes.some((other) => marketAmount(other.printing) !== marketAmount(printing)),
      lookalikes: new Set(lookalikes.map((other) => other.printing.id)),
    };
  });
}
