// Échelle verticale des graphiques de /admin/statistiques : fonction pure.

/** Pas « rond » (1, 2, 5 × 10ⁿ ; 2,5 dès les dizaines) au moins égal à `raw`, jamais sous 1 (comptages entiers). */
function niceStep(raw: number) {
  if (raw <= 1) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const factors = power >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10];
  return factors.map((factor) => factor * power).find((step) => step >= raw) ?? 10 * power;
}

/** Graduations de 0 au premier multiple du pas qui couvre `max` (4 intervalles au plus). */
export function chartTicks(max: number) {
  const step = niceStep(max / 4);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks: number[] = [];
  for (let value = 0; value <= top; value += step) ticks.push(value);
  return ticks;
}
