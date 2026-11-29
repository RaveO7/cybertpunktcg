/** Mots-clés et coût en tête de ligne : « {Quick} 1 €$, {Spend} », « {Call} », « {Play} ». */
const LEADING_COST = /^(?:\s*(?:\{[^}]+\}|\d+\s*€\$)\s*,?)+(?=\s*[^\s{:])/;

/**
 * Texte de règles en une ligne lisible pour une description ou des données structurées :
 * « {Quick} 1 €$, {Spend} Give… » → « Quick 1 €$, Spend: Give… » (sans les deux-points, le coût se
 * confondait avec l'effet dans l'extrait de Google).
 */
export function plainRules(text: string | null): string | null {
  if (!text) return null;
  return text
    .split("\n")
    .map((line) => line.replace(LEADING_COST, (cost) => `${cost.trim().replace(/,$/, "")}: `))
    .join(" ")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
