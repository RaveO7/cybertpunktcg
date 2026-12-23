import { createShareToken } from "@/lib/share-token";
import { prisma } from "@/lib/prisma";
import { expect, expectNoHorizontalScroll, settle, snap, test } from "./fixtures";

test("classeur partagé : les doubles utiles à chacun sont proposés", async ({ page, account }) => {
  const [mine, theirs] = await prisma.printing.findMany({
    where: { language: "en", isActive: true, card: { cardType: "Unit" } },
    distinct: ["cardId"],
    orderBy: { id: "asc" },
    take: 2,
  });
  const condition = await prisma.condition.findFirstOrThrow({ where: { code: "NM" } });
  const token = createShareToken();
  const owner = await prisma.user.create({ data: { email: `echange.${token.toLowerCase()}@example.com`, displayName: "Jackie" } });
  try {
    await prisma.collectionShare.create({ data: { userId: owner.id, token } });
    await prisma.collectionItem.createMany({
      data: [
        { userId: account.id, printingId: mine.id, conditionId: condition.id, quantity: 3 },
        { userId: owner.id, printingId: theirs.id, conditionId: condition.id, quantity: 2 },
      ],
    });
    // Session mémorisée sur l'appareil par une première visite : une page publique ne la vérifie pas d'elle-même.
    await page.goto("/fr");
    await expect(page.getByText("Cartes uniques", { exact: true })).toBeVisible();
    await page.goto(`/fr/classeur/${token}`);
    await page.getByText("1 carte de Jackie pour vous").click();
    await page.getByText("1 de vos doubles manque à Jackie").click();
    await expect(page.getByText("×2", { exact: true })).toBeVisible();
    await expect(page.getByText("×1", { exact: true })).toBeVisible();
    await settle(page);
    await expectNoHorizontalScroll(page);
    await snap(page, "classeur-echanges");
  } finally {
    await prisma.user.delete({ where: { id: owner.id } });
  }
});
