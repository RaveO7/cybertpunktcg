/** Photos demandées en même temps : assez pour aller vite, sans surcharger le site de l'annonce. */
const PARALLEL = 4;

/** `run` sur chaque élément, quelques-uns à la fois ; résultats dans l'ordre des éléments. */
export async function inBatches<T, R>(items: T[], run: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += PARALLEL) {
    const batch = items.slice(start, start + PARALLEL);
    results.push(...(await Promise.all(batch.map((item, i) => run(item, start + i)))));
  }
  return results;
}
