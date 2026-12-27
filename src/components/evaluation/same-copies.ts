// Reconnaît un même exemplaire photographié plusieurs fois, et le distingue de deux exemplaires de la même carte.
import { fitHomography, type Point, project, type Quad, quadBounds, quadCenter } from "@/lib/card-recognition/geometry";

export type PicturedCopy = {
  id: string;
  photoId: string;
  /** Annonce de la photo ; vide pour les photos choisies par l'utilisateur. */
  source: string;
  printing: { id: string; cardId: string };
  /** Tirages que la photo ne départage pas de celui choisi. */
  lookalikes: ReadonlySet<string>;
  /** Null : carte ajoutée à la main sans montrer sa place. */
  quad: Quad | null;
};
export type Frame = { left: number; top: number; width: number; height: number };

/** Erreur admise sur la place d'une voisine, en part de sa distance : la perspective se prolonge mal loin de la carte. */
const PLACE_TOLERANCE = 0.3;
/** Au-delà, en largeurs de carte, la place calculée ne prouve plus rien. */
const NEIGHBOUR_REACH = 3;
/** Part des cartes d'une photo revues sur une autre, disposées autrement, à partir de laquelle c'est le même lot. */
const SAME_LOT_SHARE = 0.4;
/** Part des cartes d'une photo revues sur l'ensemble des autres, à partir de laquelle elle montre le lot entier. */
const OVERVIEW_SHARE = 0.8;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Groupes d'éléments reliés de proche en proche. */
function linkedGroups<T>(items: T[], linked: (a: T, b: T) => boolean): T[][] {
  return items.reduce<T[][]>((groups, item) => {
    const joined = groups.filter((group) => group.some((other) => linked(other, item)));
    return [...groups.filter((group) => !joined.includes(group)), [...joined.flat(), item]];
  }, []);
}

const samePrinting = (a: PicturedCopy, b: PicturedCopy) =>
  a.printing.id === b.printing.id ||
  (a.printing.cardId === b.printing.cardId && (a.lookalikes.has(b.printing.id) || b.lookalikes.has(a.printing.id)));

/**
 * Voisines de `from` cherchées sur l'autre photo, là où elles seraient si rien n'avait bougé autour de la carte.
 * « moved » : une voisine devrait se voir et n'y est pas ; « unknown » : aucune ne tombe dans l'autre photo.
 */
function neighbours(from: PicturedCopy, fromPhoto: PicturedCopy[], to: PicturedCopy, toPhoto: PicturedCopy[], frame: Frame): "same" | "moved" | "unknown" {
  const target = to.quad;
  const toOther = from.quad && target && fitHomography(from.quad.map((corner, i) => ({ from: corner, to: target[i] })));
  if (!from.quad || !target || !toOther) return "unknown";
  const start = quadCenter(from.quad);
  const center = quadCenter(target);
  const reach = NEIGHBOUR_REACH * distance(from.quad[0], from.quad[1]);
  let moved = false;
  for (const { id, printing, quad } of fromPhoto) {
    if (id === from.id || !quad || distance(quadCenter(quad), start) > reach) continue;
    const { x, y } = quadCenter(quad);
    const expected = project(toOther, x, y);
    const near = PLACE_TOLERANCE * distance(expected, center);
    if (toPhoto.some((other) => other.id !== to.id && other.quad && other.printing.cardId === printing.cardId && distance(quadCenter(other.quad), expected) < near)) return "same";
    // Trop près du bord, la voisine peut être coupée et non reconnue.
    const margin = quadBounds(target).width / 2;
    const inside =
      expected.x > frame.left + margin && expected.x < frame.left + frame.width - margin && expected.y > frame.top + margin && expected.y < frame.top + frame.height - margin;
    if (inside) moved = true;
  }
  return moved ? "moved" : "unknown";
}

/** Nombre de cartes de `a` retrouvées dans `b`, exemplaire par exemplaire. */
function sharedCards(a: PicturedCopy[], b: PicturedCopy[]): number {
  const left = b.map(({ printing }) => printing.cardId);
  return a.filter(({ printing }) => {
    const at = left.indexOf(printing.cardId);
    if (at >= 0) left.splice(at, 1);
    return at >= 0;
  }).length;
}

/** Même lot étalé autrement : une bonne partie des cartes de la plus petite photo se retrouve sur l'autre. */
function sameLot(a: PicturedCopy[], b: PicturedCopy[]): boolean {
  const shared = sharedCards(a, b);
  const smaller = Math.min(a.length, b.length);
  return shared === smaller || (shared >= 2 && shared >= SAME_LOT_SHARE * smaller);
}

/**
 * Exemplaire revu sur une autre photo → celui qui compte. Pour chaque carte, les photos qui montrent le même exemplaire
 * sont réunies, et il y a autant d'exemplaires que sur celle qui en montre le plus ; les autres photos s'ajoutent.
 * `everywhere` : l'utilisateur affirme que toutes les photos montrent les mêmes cartes.
 */
export function repeatedCopies(cards: PicturedCopy[], frames: ReadonlyMap<string, Frame>, everywhere: boolean): Map<string, string> {
  const onPhoto = (id: string) => cards.filter(({ photoId }) => photoId === id);
  /**
   * Photo du lot entier, détaillé sur plusieurs autres photos : chacune n'en montre qu'une petite partie. Annonces
   * seulement : la même photo prise par l'utilisateur peut être celle de ses doubles.
   */
  const isOverview = (photo: PicturedCopy[]) => {
    const others = cards.filter(({ source, photoId }) => source === photo[0].source && photoId !== photo[0].photoId);
    return photo[0].source !== "" && sharedCards(photo, others) >= OVERVIEW_SHARE * photo.length;
  };
  const sameCopy = (a: PicturedCopy, b: PicturedCopy): boolean => {
    if (a.photoId === b.photoId || everywhere) return true;
    if (a.source !== b.source) return false;
    const [photoA, photoB] = [onPhoto(a.photoId), onPhoto(b.photoId)];
    const seen = [neighbours(a, photoA, b, photoB, frames.get(b.photoId)!), neighbours(b, photoB, a, photoA, frames.get(a.photoId)!)];
    if (seen.includes("same")) return true;
    // Une carte par photo : un vendeur remontre la sienne ; l'utilisateur, lui, photographie ses cartes une à une.
    if (a.source === "" && Math.max(photoA.length, photoB.length) < 2) return false;
    return (a.source !== "" && !seen.includes("moved")) || sameLot(photoA, photoB) || isOverview(photoA) || isOverview(photoB);
  };
  /** Part de la photo occupée par la carte, en largeur. */
  const size = ({ quad, photoId }: PicturedCopy) => (quad ? distance(quad[0], quad[1]) / frames.get(photoId)!.width : 0);

  const repeats = new Map<string, string>();
  for (const printing of linkedGroups(cards, samePrinting)) {
    for (const copies of linkedGroups(printing, sameCopy)) {
      const photos = [...new Set(copies.map(({ photoId }) => photoId))].map((id) => copies.filter(({ photoId }) => photoId === id));
      // À nombre égal, la photo la plus proche : on y lit mieux la version, donc le prix.
      const kept = photos.reduce((best, photo) => (photo.length > best.length || (photo.length === best.length && size(photo[0]) > size(best[0])) ? photo : best));
      for (const photo of photos) {
        if (photo === kept) continue;
        const free = [...kept];
        for (const copy of photo) {
          const same = free.findIndex((other) => other.printing.id === copy.printing.id);
          const [counted] = free.splice(Math.max(0, same), 1);
          repeats.set(copy.id, counted.id);
        }
      }
    }
  }
  return repeats;
}
