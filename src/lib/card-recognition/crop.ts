export type RowRange = { top: number; height: number };

/** Écart de gris (0 à 255) sous lequel une ligne est unie : marge d'une capture d'écran, jamais une vraie photo. */
const FLAT_SPREAD = 6;
/** Bande unie plus fine que cette part de la hauteur : ignorée, elle peut être dans la photo. */
const MIN_FLAT_SHARE = 0.03;

/**
 * Plus grande zone non unie d'une image RGBA : sur une capture d'écran (annonce ouverte en plein écran), la photo
 * n'occupe qu'une bande ; la garder seule permet de l'agrandir et d'y lire des cartes plus petites.
 */
export function photoRows(pixels: Uint8ClampedArray, width: number, height: number): RowRange {
  const isFlat = (y: number) => {
    let low = 255;
    let high = 0;
    for (let i = y * width * 4; i < (y + 1) * width * 4; i += 4) {
      const green = pixels[i + 1];
      if (green < low) low = green;
      if (green > high) high = green;
    }
    return high - low <= FLAT_SPREAD;
  };
  const minFlat = Math.max(2, height * MIN_FLAT_SHARE);
  let best: RowRange = { top: 0, height: 0 };
  let start = 0;
  let lastTextured = -1;
  for (let y = 0; y < height; y++) {
    if (isFlat(y)) continue;
    if (y - lastTextured - 1 >= minFlat) start = y;
    lastTextured = y;
    if (y + 1 - start > best.height) best = { top: start, height: y + 1 - start };
  }
  return best.height > 0 ? best : { top: 0, height };
}
