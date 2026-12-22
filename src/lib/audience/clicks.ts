// Carte des clics (cf. specs/site/click-map) : classement d'un clic, fonctions pures partagées par le navigateur
// (relevé) et le serveur (validation).

export const CLICK_TARGETS = ["link", "button", "field", "other"] as const;
export type ClickTarget = (typeof CLICK_TARGETS)[number];

/** Plafond de clics relevés par page affichée (et donc par lot reçu). */
export const MAX_CLICKS_PER_PAGE = 50;

// Tout ce qui réagit à un clic : un clic hors de ces éléments ne fait rien (« non cliquable »). Un élément
// focalisable seulement par script (tabindex="-1", ex. la zone principale pour le lien d'évitement) ne compte pas.
const INTERACTIVE =
  "a[href],button,input,select,textarea,label,summary,[role=button],[role=link],[role=tab],[role=checkbox],[role=switch],[role=menuitem],[role=option],[tabindex]:not([tabindex='-1'])";

/** Ce dont le classement a besoin d'un élément du DOM (testable sans navigateur). */
type Closest = { closest(selector: string): unknown };

export function classifyClick(element: Closest): { target: ClickTarget; dead: boolean } {
  if (element.closest("a[href]")) return { target: "link", dead: false };
  if (element.closest("input,select,textarea")) return { target: "field", dead: false };
  if (element.closest("button,summary,[role=button]")) return { target: "button", dead: false };
  return { target: "other", dead: !element.closest(INTERACTIVE) };
}

export type ClickPoint = { time: number; x: number; y: number };

const RAGE_WINDOW_MS = 1000;
const RAGE_RADIUS_PX = 30;

/** Troisième clic (ou plus) en moins d'une seconde à moins de 30 pixels des précédents. */
export function isRageClick(previous: readonly ClickPoint[], click: ClickPoint) {
  const near = previous.filter(
    (point) => click.time - point.time <= RAGE_WINDOW_MS && Math.hypot(click.x - point.x, click.y - point.y) <= RAGE_RADIUS_PX,
  );
  return near.length >= 2;
}

/** Position horizontale en millièmes de la largeur du document (la largeur varie d'un écran à l'autre). */
export function horizontalShare(pageX: number, documentWidth: number) {
  if (documentWidth <= 0) return 0;
  return Math.min(1000, Math.max(0, Math.round((pageX / documentWidth) * 1000)));
}
