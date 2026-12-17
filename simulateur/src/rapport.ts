// Mise en forme Markdown des résultats d'étude (tableaux bruts ; l'analyse rédigée s'appuie dessus).
import type { runStudy } from "./etude";

type Results = Awaited<ReturnType<typeof runStudy>>;

const pct = (x: number) => `${(x * 100).toFixed(1)} %`;
const signed = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)} pts`;

function table(head: string[], rows: (string | number)[][]) {
  return [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
}

export function renderReport(r: Results): string {
  const out: string[] = [];
  out.push(`# Simulation : ${r.deck.name}`, "");
  out.push(`Legends : ${r.deck.legends.join(", ")} · ${r.matchs} matchs Bo3 (${r.games} parties) simulés · ${r.date.slice(0, 10)}`, "");
  out.push(`## Bilan contre le méta`, "", `Matchs Bo3 gagnés : **${pct(r.overall.winRate)}** ± ${pct(r.overall.ci)} (${r.overall.n} matchs) — partie 1 (liste adverse inconnue) : ${pct(r.overall.game1)}, parties 2-3 : ${pct(r.overall.games23)} ; parties en commençant : ${pct(r.overall.onPlay)}, en second : ${pct(r.overall.onDraw)}.`, "");
  out.push(table(["Adversaire", "Matchs gagnés", "± IC 95 %", "Partie 1", "Parties 2-3", "En 1er", "En 2e", "Tours moyens"], r.matchups.map((m) => [m.rival, pct(m.winRate), pct(m.ci), pct(m.game1), pct(m.games23), pct(m.onPlay), pct(m.onDraw), m.avgTurns.toFixed(1)])), "");
  out.push(`## Classement du méta (toutes rondes en Bo3, ~80 matchs par paire)`, "", table(["Rang", "Deck", "Matchs gagnés en moyenne"], r.ranking.map((x, i) => [i + 1, x.deck, pct(x.fieldWR)])), "");
  out.push(`## Impact des cartes`, "", "« Vue » = en main de départ ou piochée. Impact = victoires quand vue − victoires quand jamais vue.", "");
  out.push(
    table(
      ["Carte", "Ex.", "Impact", "Vue", "Jouée", "Tour moyen", "Ventes / partie"],
      r.cards.map((c) => [c.name, c.copies, signed(c.impact), pct(c.seenWR), `${pct(c.playedWR)} (${c.playedGames})`, c.avgTurnPlayed.toFixed(1), c.soldRate.toFixed(2)]),
    ),
    "",
  );
  out.push(`## Combinaisons jouées dans le même tour`, "", table(["Combinaison", "Parties", "Victoires", "Écart"], r.combos.map((c) => [`${c.a} + ${c.b}`, c.n, pct(c.winRate), signed(c.uplift)])), "");
  out.push(`## Legends`, "", table(["Legend", "Parties appelée", "Victoires", "Go Solo", "Victoires après Go Solo"], r.moments.legends.map((l) => [l.name, l.calledGames, pct(l.callWR), l.soloGames, l.soloGames ? pct(l.soloWR) : "—"])), "");
  for (const [name, rows] of Object.entries(r.moments.soloTiming)) {
    out.push(`### Go Solo de ${name} selon le tour`, "", table(["Tour du joueur", "Parties", "Victoires"], rows.filter((x) => x.n >= 30).map((x) => [x.turn, x.n, pct(x.winRate)])), "");
  }
  out.push(`## Mains de départ (${r.opening.hands} mains × ${r.opening.perHand} parties gardées et ${r.opening.perHand} avec mulligan)`, "");
  out.push(`Garder en moyenne : ${pct(r.opening.meanKeep)} · mulligan : ${pct(r.opening.meanMull)}`, "");
  out.push(table(["Type de main", "Mains", "Garder", "Mulligan", "Écart"], r.opening.categories.map((c) => [c.category, c.hands, pct(c.keepWR), pct(c.mullWR), signed(c.delta)])), "");
  out.push(`### Cartes qui rendent une main gardable`, "", table(["Carte", "Mains", "Intérêt de garder"], r.opening.cards.map((c) => [c.name, c.hands, signed(c.delta)])), "");
  out.push(`### Meilleures mains`, "", ...r.opening.best.map((b) => `- ${pct(b.keepWR)} : ${b.hand.join(", ")}`), "");
  out.push(`### Pires mains`, "", ...r.opening.worst.map((b) => `- ${pct(b.keepWR)} (mulligan ${pct(b.mullWR)}) : ${b.hand.join(", ")}`), "");
  out.push(`## Politiques testées`, "", table(["Politique", "Victoires", "± IC 95 %"], r.policies.map((p) => [p.name, pct(p.winRate), pct(p.ci)])), "");
  out.push(`## Optimisation de la liste`, "");
  out.push(r.optimization.steps.length ? r.optimization.steps.map((s) => `- −${s.out} +${s.in} : ${pct(s.before)} → ${pct(s.after)}`).join("\n") : "- aucun échange ne bat la liste d'origine de façon nette", "");
  out.push(`Liste d'origine : ${pct(r.optimization.original)} · liste optimisée : ${pct(r.optimization.optimized)} (${r.optimization.n} matchs Bo3 chacune).`, "");
  out.push(table(["Carte", "Ex."], Object.entries(r.optimization.list).map(([n, c]) => [n, c])), "");
  out.push(`## Ce que l'IA a appris (poids de l'évaluation)`, "", table(["Critère", "Poids"], Object.entries(r.weights).map(([k, v]) => [k, v])), "");
  return out.join("\n");
}
