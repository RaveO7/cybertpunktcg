// Recherche du meilleur deck sans liste de départ :
//   1. criblage de tous les trios de Legends permis (decks initiaux tirés selon le méta et la courbe de coût) ;
//   2. évolution génétique des meilleurs trios (un îlot par trio, croisement et mutation, 40 à 50 cartes) contre
//      le méta de la base locale et un panthéon des meilleurs decks trouvés ;
//   3. validation des finalistes en matchs Bo3 neufs par l'IA publiée, side du gagnant, puis ses matchups publiés
//      (Bo3 avec le side appliqué entre les parties).
// Criblage et évolution : IA rapide, matchs Bo3 sans side notés par partie.
// Tout deck reste dans les règles de construction (réparation après chaque opération, contrôle final par l'app).
import { rapide, type AgentSpec } from "../agents";
import type { MetaDeck } from "../decks";
import type { DeckList } from "../engine";
import { mulberry32 } from "../engine";
import { r1, type Defs } from "../guide/analyses";
import type { Plafond } from "../etude/commun";
import { sideDeck, validerSide, type SideValide } from "../guide/side";
import type { GreedyOptions } from "../ia";
import type { MatchResult, Pool } from "../pool";
import { miroir } from "../premier-joueur";
import { colonnesBo3, tauxMatchs, tauxParties } from "../resultats";
import type { MatchTask } from "../worker";
import { cardPopularity, crossoverDecks, initialDeck, mutateDeck, toDeckList, type DeckContext, type DeckGenome } from "./genome-deck";
import { ownedAllowed, possibleTrios } from "./regles";

export type Colonnes = ReturnType<typeof colonnesBo3>;
export type Evaluated = { genome: DeckGenome; score: number; per: Record<string, number>; cols: Record<string, Colonnes> };
export type TrioRank = { legends: string[]; score: number; best: Evaluated };
export type GenerationRow = { generation: number; trio: string[]; meilleur: number; moyenne: number };

export type SearchResult = {
  trios: TrioRank[];
  generations: GenerationRow[];
  finalists: (Evaluated & { matchs: number })[];
  winner: Evaluated & { matchs: number };
  hall: DeckList[];
  side: SideValide;
  volumes: { criblage: number; evolution: { trios: number; population: number; generations: number; parParAdversaire: number }; validation: number; matchsPublies: number };
};

const HALL_SIZE = 4;
const ELITE = 2;

/**
 * Note de chaque deck contre chaque adversaire en matchs Bo3 (sièges alternés, mêmes graines pour tous les decks) :
 * taux de parties (étapes de volume) ou de matchs gagnés (validation).
 */
async function evaluate(pool: Pool, genomes: DeckGenome[], opponents: DeckList[], spec: AgentSpec, matchs: number, seed: number, note: "parties" | "matchs"): Promise<Evaluated[]> {
  const tasks: MatchTask[] = [];
  genomes.forEach((g, i) => {
    const deck = toDeckList(g, `d${i}`);
    opponents.forEach((opp, j) => {
      for (let m = 0; m < matchs; m++) {
        const { k, first } = miroir(m);
        tasks.push({ decks: [deck, opp], seed: seed + j * 10_007 + k, agents: [spec, spec], first, tag: `${i}|${j}` });
      }
    });
  });
  const byTag = new Map<string, MatchResult[]>();
  for (const r of await pool.runMatches(tasks)) byTag.set(r.tag as string, [...(byTag.get(r.tag as string) ?? []), r]);
  return genomes.map((genome, i) => {
    const ms = (j: number) => byTag.get(`${i}|${j}`) as MatchResult[];
    const per = Object.fromEntries(opponents.map((opp, j) => [opp.name, 100 * (note === "parties" ? tauxParties(ms(j)) : tauxMatchs(ms(j)))]));
    const cols = Object.fromEntries(opponents.map((opp, j) => [opp.name, colonnesBo3(ms(j))]));
    const score = Object.values(per).reduce((s, x) => s + x, 0) / opponents.length;
    return { genome, score, per, cols };
  });
}

function tournament(pop: Evaluated[], rng: () => number) {
  let best = pop[Math.floor(rng() * pop.length)];
  for (let i = 1; i < 3; i++) {
    const c = pop[Math.floor(rng() * pop.length)];
    if (c.score > best.score) best = c;
  }
  return best.genome;
}

/** `plafond` : exemplaires utilisables par carte, Legends comprises (3, ou ceux de la collection du joueur). */
export type SearchOptions = { scale: number; trios: number; seed: number; matchsPublies: number; plafond: Plafond; log: (s: string) => void };

/** IA des étapes de volume (rapide) et de la validation publiée (forte si adoptée et si le mode le prévoit). */
export type IasRecherche = { rapide: GreedyOptions; publiee: AgentSpec };

export async function searchBestDeck(pool: Pool, defs: Defs, metas: MetaDeck[], ias: IasRecherche, o: SearchOptions): Promise<SearchResult> {
  const w = rapide(ias.rapide);
  const n = (x: number, min = 1) => Math.max(min, Math.round(x * o.scale));
  // Nombre pair de matchs par adversaire (autant en premier qu'en second), pour environ x parties.
  const even = (x: number) => 2 * n(x / 5);
  const rng = mulberry32(o.seed);
  const popularity = cardPopularity(metas);
  const ctxOf = new Map<string, DeckContext>();
  const ctx = (legends: string[]) => {
    const key = legends.join("+");
    if (!ctxOf.has(key)) ctxOf.set(key, { defs, allowed: ownedAllowed(defs, legends, o.plafond), popularity, plafond: o.plafond });
    return ctxOf.get(key) as DeckContext;
  };
  const trios = possibleTrios(defs, o.plafond);

  // 1. Criblage : quelques decks initiaux par trio (trois à pleine échelle), contre le méta.
  const screenDecks = n(3);
  const screenPer = even(4);
  o.log(`1/3 criblage de ${trios.length} trios (${screenPer} matchs Bo3 par adversaire et par deck, ${metas.length} adversaires)`);
  const ranks: TrioRank[] = [];
  const CHUNK = 60;
  for (let s = 0; s < trios.length; s += CHUNK) {
    const chunk = trios.slice(s, s + CHUNK);
    const genomes = chunk.flatMap((legends) => Array.from({ length: screenDecks }, () => ({ legends, counts: initialDeck(ctx(legends), rng) })));
    const ev = await evaluate(pool, genomes, metas, w, screenPer, 20_000_000 + s, "parties");
    chunk.forEach((legends, i) => {
      const best = ev.slice(i * screenDecks, (i + 1) * screenDecks).reduce((a, b) => (b.score > a.score ? b : a));
      ranks.push({ legends, score: r1(best.score), best });
    });
    o.log(`   ${Math.min(s + CHUNK, trios.length)}/${trios.length} trios`);
  }
  ranks.sort((a, b) => b.score - a.score);

  // 2. Évolution : un îlot par trio retenu ; adversaires = méta + panthéon des meilleurs decks trouvés.
  const kept = ranks.slice(0, o.trios);
  const popSize = n(16, 4);
  const gens = n(20);
  const per = even(20);
  o.log(`2/3 évolution de ${kept.length} trios (population ${popSize}, ${gens} générations, ${per} matchs Bo3 par adversaire)`);
  let islands: DeckGenome[][] = kept.map((t) => [t.best.genome, ...Array.from({ length: popSize - 1 }, () => ({ legends: t.legends, counts: mutateDeck(t.best.genome.counts, ctx(t.legends), rng) }))]);
  const hall: { deck: DeckList }[] = [];
  let hallEntries = 0;
  const generations: GenerationRow[] = [];
  let last: Evaluated[][] = [];
  for (let gen = 1; gen <= gens; gen++) {
    const opponents = [...metas, ...hall.map((h) => h.deck)];
    const ev = await evaluate(pool, islands.flat(), opponents, w, per, 30_000_000 + gen * 1_000_003, "parties");
    last = islands.map((_, k) => ev.slice(k * popSize, (k + 1) * popSize).sort((a, b) => b.score - a.score));
    last.forEach((pop, k) => generations.push({ generation: gen, trio: kept[k].legends, meilleur: r1(pop[0].score), moyenne: r1(pop.reduce((s, x) => s + x.score, 0) / pop.length) }));
    const top = last.map((pop) => pop[0]).sort((a, b) => b.score - a.score)[0];
    // Entrée au panthéon : le meilleur deck de la génération doit battre chacun de ses membres (parties de cette génération).
    if (hall.every((h) => top.per[h.deck.name] > 50)) {
      hall.push({ deck: toDeckList(top.genome, `Panthéon ${++hallEntries}`) });
      if (hall.length > HALL_SIZE) hall.shift();
    }
    o.log(`   génération ${gen}/${gens} : meilleur ${r1(top.score)} % (${top.genome.legends.map((c) => defs.get(c)?.name).join(" / ")})`);
    if (gen < gens)
      islands = last.map((pop) => {
        const legends = pop[0].genome.legends;
        const c = ctx(legends);
        const next = pop.slice(0, ELITE).map((x) => x.genome);
        while (next.length < popSize) next.push({ legends, counts: mutateDeck(crossoverDecks(tournament(pop, rng).counts, tournament(pop, rng).counts, c, rng), c, rng) });
        return next;
      });
  }

  // 3. Validation : les 3 meilleurs decks (tous îlots confondus) en matchs neufs par l'IA publiée, puis side du gagnant.
  const valPer = Math.max(10, 2 * Math.round(o.matchsPublies / 8));
  const opponents = [...metas, ...hall.map((h) => h.deck)];
  const candidates = last.map((pop) => pop[0]).sort((a, b) => b.score - a.score).slice(0, 3);
  o.log(`3/3 validation de ${candidates.length} finalistes (${valPer} matchs Bo3 par adversaire) puis side`);
  const finalists = (await evaluate(pool, candidates.map((c) => c.genome), opponents, ias.publiee, valPer, 90_000_000, "matchs"))
    .map((f) => ({ ...f, matchs: valPer * opponents.length }))
    .sort((a, b) => b.score - a.score);
  const winner = finalists[0];
  const best = toDeckList(winner.genome, "Meilleur deck");
  const sideCalcule = await sideDeck(pool, defs, best, metas, ias.rapide, { tri: n(200), echanges: n(300) }, o.log, o.plafond);
  o.log(`   matchups publiés : ${o.matchsPublies} matchs Bo3 par adversaire, sans puis avec side`);
  const side = { ...sideCalcule, resultat: (await validerSide(pool, defs, best, metas, sideCalcule, ias.publiee, o.matchsPublies)).resultat };
  return {
    trios: ranks,
    generations,
    finalists,
    winner,
    hall: hall.map((h) => h.deck),
    side,
    volumes: { criblage: screenPer * screenDecks * metas.length, evolution: { trios: kept.length, population: popSize, generations: gens, parParAdversaire: per }, validation: valPer, matchsPublies: o.matchsPublies },
  };
}
