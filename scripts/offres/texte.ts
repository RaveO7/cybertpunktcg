// Ce que le titre d'une annonce dit de l'article : carte et tirage, produit scellé, quantité, alertes.
import { isCard, type Product } from "./catalogue";

/** Minuscules sans accent ni ponctuation ; β et ses imitations deviennent « beta ». */
export const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[βɓ]\s?(?=\d)/g, "beta ")
    .replace(/[βɓ]/g, "beta")
    .replace(/🇫🇷/gu, " fr ")
    .replace(/🇬🇧|🇺🇸/gu, " en ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const FAMILIES: [RegExp, RegExp][] = [
  [/\bbox ?toppers?\b|\btopper\b/, /^boxtoppers/],
  [/\bpre ?(?:re)?lease\b|\bavant premiere\b/, /^prerelease/],
  [/\bbrawls?\b/, /^nightcitybrawl/],
  [/\bshowdowns?\b/, /^nightcityshowdown/],
  [/\bedgerunner opens?\b/, /^edgerunneropen/],
  [/\bjudge\b/, /^judge/],
  [/\bsd ?01\b|\bstarter\b|\bdemarrage\b/, /starterdeck/],
  [/\balpha\b|\ba0\d\d\b/, /^alphakit/],
];
/** Rareté nommée par le titre. */
export const toldRarity = (title: string) => RARITIES.find(([told]) => told.test(plain(title)))?.[1];
const RARITIES: [RegExp, RegExp][] = [
  [/\biconi(c|que|ca|co)s?\b/, /^Iconic/],
  [/\bsecr[eè]te?s?( rare)?\b|\bsecreta\b/, /Secret/],
  [/\bepi(c|que|ca|co)s?\b/, /^Epic/],
];
const FRENCH = /\b(fr|vf|francais(es?)?|french)\b/;
const ENGLISH = /\b(en|eng|vo|anglais(es?)?|english|inglese|ingles)\b/;

export type TextMatch = {
  /** Tirages que le titre permet, le mieux coté en dernier ; vide : aucune carte nommée. */
  candidates: Product[];
  /** Un seul prix possible d'après le titre. */
  sure: boolean;
};

const names = new WeakMap<Product, string[]>();
/** Noms propres au tirage : le sous-titre d'une légende la désigne mieux que son nom, partagé par plusieurs cartes. */
function exactNames(product: Product): string[] {
  let known = names.get(product);
  if (!known) {
    const localized = product.localizedName?.split(" — ") ?? [];
    const own = product.subname ? [product.subname, localized[1]] : [product.name, localized[0]];
    known = own.filter((name) => name != null).map(plain).filter((name) => name.length >= 4);
    names.set(product, known);
  }
  return known;
}

const contains = (title: string, name: string) => ` ${title} `.includes(` ${name} `);
/** Garde ceux qui conviennent ; si aucun, l'indice ne servait à rien. */
const narrow = <T>(items: T[], keep: (item: T) => boolean) => {
  const kept = items.filter(keep);
  return kept.length > 0 ? kept : items;
};

export function matchCard(rawTitle: string, products: Product[]): TextMatch {
  const title = plain(rawTitle);
  const cards = products.filter(isCard);
  const exact = cards.filter((card) => exactNames(card).some((name) => contains(title, name)));
  let candidates = exact.length > 0 ? exact : cards.filter(({ name }) => plain(name).length >= 4 && contains(title, plain(name)));
  if (candidates.length === 0 && /\bv\b/.test(title)) candidates = cards.filter(({ name }) => name === "V");

  // « B141 », « β005 », « 088 », « MS01-045 » : 1 à 3 chiffres suivis au besoin de la version a ou b.
  const numbers = [...title.matchAll(/\b(?:ms01 ?|sd01 ?|beta ?|b|a|n)?(\d{3})([ab])?\b/g)].map(([, digits, version]): { digits: string; version: string | undefined } => ({ digits, version }));
  // « n°20 » : numéro écrit sans ses zéros.
  for (const [, digits] of title.matchAll(/\bn ?(\d{1,2})\b/g)) numbers.push({ digits: digits.padStart(3, "0"), version: undefined });
  const hasNumber = ({ number }: Product) => numbers.some(({ digits, version }) => number.replace(/^\D+/, "").startsWith(digits) && (!version || number.endsWith(version)));
  if (candidates.length === 0) return { candidates: [], sure: false };
  const numbered = candidates.filter(hasNumber);
  if (numbered.length > 0) candidates = numbered;

  const beta = /\b(beta|b ?\d{3})\b/.test(title);
  const family = FAMILIES.find(([told]) => told.test(title))?.[1];
  candidates = family ? narrow(candidates, ({ setCode }) => family.test(setCode)) : narrow(candidates, ({ setCode }) => setCode.startsWith("welcometonightcity"));
  candidates = narrow(candidates, ({ setCode }) => setCode.includes("beta") === beta);
  const rarity = toldRarity(rawTitle);
  if (rarity) candidates = narrow(candidates, (card) => rarity.test(card.rarity ?? ""));
  const [french, english] = [FRENCH.test(title), ENGLISH.test(title)];
  if (french !== english) candidates = narrow(candidates, ({ language }) => language === (french ? "fr" : "en"));

  const byPrice = [...candidates].sort((a, b) => (a.prices.trend ?? 0) - (b.prices.trend ?? 0));
  const [low, high] = [byPrice[0].prices.trend ?? 0, byPrice[byPrice.length - 1].prices.trend ?? 0];
  const sameCard = new Set(candidates.map(({ name, subname }) => `${name}|${subname}`)).size === 1;
  return { candidates: byPrice, sure: sameCard && (numbered.length > 0 || rarity != null || exact.length > 0) && high - low <= Math.max(0.5, 0.25 * high) };
}

/** Exemplaires d'une même carte : « 3x », « x2 », « lot de 2 », « playset ». */
export function copies(rawTitle: string): number {
  const title = plain(rawTitle);
  const told = /\b(\d) ?x\b/.exec(title) ?? /\bx ?(\d)\b/.exec(title) ?? /\blot de (\d)\b/.exec(title);
  if (told) return Math.max(1, Number(told[1]));
  return /\bplay ?set\b|\btriple\b/.test(title) ? 3 : 1;
}

/** Nombre de cartes annoncé d'un lot, titre puis description. */
export function lotSize(title: string, description: string): number | null {
  for (const text of [title, description].map(plain)) {
    const told = /\b(\d{1,4}) ?(?:x )?(?:\w+ ){0,2}?(?:cartes?|cards?|karten|carte|cartas)\b/.exec(text) ?? /\b(?:lot|set|lotto|lote) (?:de|of|di|von)? ?(\d{1,4})\b/.exec(text);
    const size = told ? Number(told[1]) : 0;
    // « Cyberpunk 2077 cartes » n'est pas un lot de 2077 cartes.
    if (size > 1 && size !== 2077) return size;
  }
  return null;
}

/** `fromTitle` : l'édition est dans le titre ; sinon elle vient de la description, moins fiable. */
export type SealedMatch = { product: Product; quantity: number; sure: boolean; fromTitle: boolean; boosters: number | null };

const SEALED_NAMES: Record<string, (title: string, beta: boolean) => string> = {
  case: (title, beta) => (/\bburn bright\b/.test(title) ? "Edgerunners: Burn Bright 6 Booster Box Case" : `Welcome to Night City - ${beta ? "Beta" : "Retail"} 6 Booster Box Case`),
  display: (title, beta) => (/\bburn bright\b/.test(title) ? "Edgerunners: Burn Bright Booster Box" : `Welcome to Night City - ${beta ? "Beta" : "Retail"} Booster Box`),
  booster: (title, beta) => {
    if (/\bbrawls?\b|\bparti[ct]\w+\b/.test(title)) return "Night City Brawl S1 Participation Pack";
    if (/\bbraindance\b/.test(title)) return "Edgerunner Open S1 Braindance Pack";
    return /\bburn bright\b/.test(title) ? "Edgerunners: Burn Bright Booster" : `Welcome to Night City - ${beta ? "Beta" : "Retail"} Booster`;
  },
  starter: (title, beta) => `${/\bheist\b|\bcasse\b/.test(title) ? "The Heist" : "Embracing Power"} - ${/\bdemo\b/.test(title) ? "Demo Deck" : `${beta ? "Beta" : "Retail"} Starter Deck`}`,
  kit: (title, beta) => (/\balpha\b/.test(title) ? "Alpha Kit" : `Pre-Release ${beta ? "Beta" : "Retail"} Kit`),
};
/** Boosters par produit : le display bêta en contient 36, le Retail 24. */
const boostersIn = (format: string, beta: boolean) => ({ booster: 1, display: beta ? 36 : 24, case: 6 * (beta ? 36 : 24) })[format] ?? null;
const FORMAT_WORDS: Record<string, string> = { case: "cases?", display: "(?:displays?|boxes|box|boites?)", booster: "(?:boosters?|packs?|buste|bustine|sobres?)", starter: "(?:starters?|decks?)", kit: "kits?" };

export function matchSealed(format: string, rawTitle: string, description: string, products: Product[]): SealedMatch | null {
  const title = plain(rawTitle);
  // Carton de kits : Cardmarket ne le cote pas, et le nombre de kits n'est pas dit.
  if (format === "kit" && /\bcase\b/.test(title)) return null;
  const told = `${title} ${plain(description)}`;
  // L'édition vient du titre, sinon de la description ; à défaut Retail, la moins chère : la cote reste prudente.
  const titled = /\bbeta\b|\b36\b/.test(title);
  const beta = titled || (!/\bretail\b/.test(told) && /\bbeta\b|\b36 boosters?\b/.test(told));
  const named = /\bretail\b|\bburn bright\b|\bbrawls?\b|\balpha\b|\bdemo\b|\b24 boosters?\b/;
  // Le français n'existe qu'en Retail.
  const fromTitle = titled || named.test(title) || FRENCH.test(title);
  const known = fromTitle || beta || named.test(told);
  const wanted = SEALED_NAMES[format](title, beta);
  const product = products.find((item) => !isCard(item) && item.name === wanted);
  if (!product) return null;
  const words = FORMAT_WORDS[format];
  const amount = new RegExp(`\\b(\\d{1,2}) ?x? ?(?:\\w+ )?${words}\\b`).exec(title) ?? /\bx ?(\d{1,2})\b/.exec(title);
  const quantity = amount && Number(amount[1]) > 0 && !(format === "case" && amount[1] === "6") && !(format === "display" && Number(amount[1]) > 12) ? Number(amount[1]) : 1;
  const both = format === "starter" && !/\bheist\b|\bcasse\b|\bembracing\b|\bpouvoir\b/.test(title);
  const boosters = boostersIn(format, beta);
  return { product, quantity, sure: known && !both, fromTitle, boosters: boosters && boosters * quantity };
}

const ALERTS: [string, RegExp][] = [
  ["reservee", /\breserve[er]?\w*\b|\bne pas acheter\b|\b(tcg|cyberpunk|cartes?|lot) pour [a-z]+$/],
  ["recherche", /^(je )?(recherche|cherche|achete|looking for|wtb)\b/],
  ["non_officielle", /\bprox(y|ies)\b|\bcustom\b|\bfan ?(made|art)\b|\bwaifu\b|\borica\b|\bnon officiel\w*\b|\bunofficial\b|\breplica\b|\bmetal card\b|\bimprime\w* 3d\b/],
  ["a_l_unite", /\b(a l )?unite\b|\bunitaire\b|\bpiece\b|\bchacune?\b|\bau choix\b|\bunidad\b|\beach\b|\bcad(auno|auna)?\b|\bper card\b|\bprix en (mp|message|prive)\b/],
  ["gradee", /\bpsa\b|\bpca\b|\bcgc\b|\bbgs\b|\bgraded\b|\bgradee?\b|\bcollect ?aura\b/],
  ["precommande", /\bpre ?commande\b|\bpre ?order\b|\bprevente\b/],
  ["abimee", /\babimee?s?\b|\bdamaged\b|\bplayed\b|\bpliee?\b|\brayee?s?\b|\bdefauts?\b|\bcoin corne\b|\bcornee?\b/],
  ["echange", /\bechanges?\b|\btrade\b|\bscambio\b/],
];
/** Le vendeur dit que le produit est fermé. */
export const saysSealed = (title: string, description: string) => /\bscelle\w*|\bsealed\b|\bsigillat\w*|\bsellad\w*|\bprecintad\w*|\bblister\b|\bversiegelt\b|\bovp\b|\bneufs?\b|\bnew\b|\bnuov[oai]\b|\bjamais ouvert\w*|\bnon ouvert\w*/.test(`${plain(title)} ${plain(description)}`);

export function alerts(title: string, description: string): string[] {
  const [short, long] = [plain(title), `${plain(title)} ${plain(description)}`];
  // Réservée ou recherchée : le titre seul, une description parle souvent d'autre chose.
  return ALERTS.filter(([code, told]) => told.test(code === "reservee" || code === "recherche" || code === "non_officielle" ? short : long)).map(([code]) => code);
}
