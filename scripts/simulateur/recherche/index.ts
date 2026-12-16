// Recherche du meilleur deck sans liste de départ :
//   1. criblage de tous les trios de Legends permis (decks initiaux tirés selon le méta et la courbe de coût) ;
//   2. évolution génétique des meilleurs trios (un îlot par trio, croisement et mutation, 40 à 50 cartes) contre
//      le méta de la base locale et un panthéon des meilleurs decks trouvés ;
//   3. validation des finalistes sur des parties neuves, puis side du gagnant.
// Tout deck reste dans les règles de construction (réparation après chaque opération, contrôle final par l'app).
import type { MetaDeck } from "../decks";
import type { DeckList } from "../engine";
import { mulberry32 } from "../engine";
import { r1, win, type Defs } from "../guide/analyses";
import { SANS_PLAFOND } from "../etude";
import { sideDeck, type SideResult } from "../guide/side";
import type { GreedyOptions } from "../ia";
import type { Pool, Result } from "../pool";
import type { Task } from "../worker";
import { cardPopularity, crossoverDecks, initialDeck, mutateDeck, toDeckList, type DeckContext, type DeckGenome } from "./genome-deck";
import { allowedCards, legendTrios } from "./regles";

export type Evaluated = { genome: DeckGenome; score: number; per: Record<string, number> };
export type TrioRank = { legends: string[]; score: number; best: Evaluated };
export type GenerationRow = { generation: number; trio: string[]; meilleur: number; moyenne: number };

export type SearchResult = {
  trios: TrioRank[];
  generations: GenerationRow[];
  finalists: (Evaluated & { parties: number })[];
  winner: Evaluated & { parties: number };
  hall: DeckList[];
  side: SideResult;
  volumes: { criblage: number; evolution: { trios: number; population: number; generations: number; parParAdversaire: number }; validation: number };
};

const HALL_SIZE = 4;
const ELITE = 2;

/** Note de chaque deck contre chaque adversaire (sièges alternés, mêmes graines pour tous les decks). */
async function evaluate(pool: Pool, genomes: DeckGenome[], opponents: DeckList[], w: GreedyOptions, perOpp: number, seed: number): Promise<Evaluated[]> {
  const tasks: Task[] = [];
  genomes.forEach((g, i) => {
    const deck = toDeckList(g, `d${i}`);
    opponents.forEach((opp, j) => {
      for (let k = 0; k < perOpp; k++) tasks.push({ decks: [deck, opp], seed: seed + j * 10_007 + k, agents: [w, w], first: (k % 2) as 0 | 1, tag: `${i}|${j}` });
    });
  });
  const byTag = new Map<string, Result[]>();
  for (const r of await pool.run(tasks)) byTag.set(r.tag as string, [...(byTag.get(r.tag as string) ?? []), r]);
  return genomes.map((genome, i) => {
    const per = Object.fromEntries(opponents.map((opp, j) => {
      const rs = byTag.get(`${i}|${j}`) as Result[];
      return [opp.name, (100 * rs.reduce((s, r) => s + win(r), 0)) / rs.length];
    }));
    const score = Object.values(per).reduce((s, x) => s + x, 0) / opponents.length;
    return { genome, score, per };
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

export type SearchOptions = { scale: number; trios: number; seed: number; log: (s: string) => void };

export async function searchBestDeck(pool: Pool, defs: Defs, metas: MetaDeck[], w: GreedyOptions, o: SearchOptions): Promise<SearchResult> {
  const n = (x: number, min = 1) => Math.max(min, Math.round(x * o.scale));
  // Nombre pair de parties par adversaire : autant en premier qu'en second.
  const even = (x: number) => 2 * n(x / 2);
  const rng = mulberry32(o.seed);
  const popularity = cardPopularity(metas);
  const ctxOf = new Map<string, DeckContext>();
  const ctx = (legends: string[]) => {
    const key = legends.join("+");
    if (!ctxOf.has(key)) ctxOf.set(key, { defs, allowed: allowedCards(defs, legends), popularity });
    return ctxOf.get(key) as DeckContext;
  };
  const trios = legendTrios(defs).filter((t) => ctx(t).allowed.length * 3 >= 40);

  // 1. Criblage : quelques decks initiaux par trio (trois à pleine échelle), contre le méta.
  const screenDecks = n(3);
  const screenPer = even(4);
  o.log(`1/3 criblage de ${trios.length} trios (${screenPer} parties par adversaire et par deck, ${metas.length} adversaires)`);
  const ranks: TrioRank[] = [];
  const CHUNK = 60;
  for (let s = 0; s < trios.length; s += CHUNK) {
    const chunk = trios.slice(s, s + CHUNK);
    const genomes = chunk.flatMap((legends) => Array.from({ length: screenDecks }, () => ({ legends, counts: initialDeck(ctx(legends), rng) })));
    const ev = await evaluate(pool, genomes, metas, w, screenPer, 20_000_000 + s);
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
  o.log(`2/3 évolution de ${kept.length} trios (population ${popSize}, ${gens} générations, ${per} parties par adversaire)`);
  let islands: DeckGenome[][] = kept.map((t) => [t.best.genome, ...Array.from({ length: popSize - 1 }, () => ({ legends: t.legends, counts: mutateDeck(t.best.genome.counts, ctx(t.legends), rng) }))]);
  const hall: { deck: DeckList }[] = [];
  let hallEntries = 0;
  const generations: GenerationRow[] = [];
  let last: Evaluated[][] = [];
  for (let gen = 1; gen <= gens; gen++) {
    const opponents = [...metas, ...hall.map((h) => h.deck)];
    const ev = await evaluate(pool, islands.flat(), opponents, w, per, 30_000_000 + gen * 1_000_003);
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

  // 3. Validation : les 3 meilleurs decks (tous îlots confondus) sur des parties neuves, puis side du gagnant.
  const valPer = even(400);
  const opponents = [...metas, ...hall.map((h) => h.deck)];
  const candidates = last.map((pop) => pop[0]).sort((a, b) => b.score - a.score).slice(0, 3);
  o.log(`3/3 validation de ${candidates.length} finalistes (${valPer} parties par adversaire) puis side`);
  const finalists = (await evaluate(pool, candidates.map((c) => c.genome), opponents, w, valPer, 90_000_000))
    .map((f) => ({ ...f, parties: valPer * opponents.length }))
    .sort((a, b) => b.score - a.score);
  const winner = finalists[0];
  const side = await sideDeck(pool, defs, toDeckList(winner.genome, "Meilleur deck"), metas, w, { tri: n(200), echanges: n(300), validation: n(1500) }, o.log, SANS_PLAFOND);
  return {
    trios: ranks,
    generations,
    finalists,
    winner,
    hall: hall.map((h) => h.deck),
    side,
    volumes: { criblage: screenPer * screenDecks * metas.length, evolution: { trios: kept.length, population: popSize, generations: gens, parParAdversaire: per }, validation: valPer },
  };
}
