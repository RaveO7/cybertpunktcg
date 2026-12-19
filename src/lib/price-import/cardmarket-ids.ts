// Garde sur chaque impression l'id du produit Cardmarket que l'import lui a relié (liens d'achat CardNexus).
import type { PrismaClient } from "@prisma/client";

/**
 * N'écrit que les différences : le premier import remplit tout, les suivants presque rien.
 * Une impression qui n'est plus reliée repasse à null, comme son prix disparaît.
 */
export async function syncCardmarketProductIds(
  prisma: PrismaClient,
  assignments: { printingId: string; productId: number }[],
) {
  const wanted = new Map<string, number>();
  for (const assignment of assignments) {
    if (!wanted.has(assignment.printingId)) wanted.set(assignment.printingId, assignment.productId);
  }
  const current = await prisma.printing.findMany({ select: { id: true, cardmarketProductId: true } });
  const byProduct = new Map<number | null, string[]>();
  for (const printing of current) {
    const next = wanted.get(printing.id) ?? null;
    if (next === printing.cardmarketProductId) continue;
    const ids = byProduct.get(next) ?? [];
    ids.push(printing.id);
    byProduct.set(next, ids);
  }
  // Paquets de 1000 ids : la remise à null du premier import en touche des milliers (limite de paramètres SQL).
  const operations = [...byProduct].flatMap(([productId, ids]) => {
    const chunks = [];
    for (let index = 0; index < ids.length; index += 1000) {
      chunks.push(prisma.printing.updateMany({ where: { id: { in: ids.slice(index, index + 1000) } }, data: { cardmarketProductId: productId } }));
    }
    return chunks;
  });
  for (let index = 0; index < operations.length; index += 200) {
    await prisma.$transaction(operations.slice(index, index + 200));
  }
}
