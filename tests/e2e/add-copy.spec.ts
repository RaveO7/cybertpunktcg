import type { Page } from "@playwright/test";
import { prisma } from "@/lib/prisma";
import { SEALED_SET_PREFIX } from "@/lib/reference-data";
import { expect, settle, test } from "./fixtures";

/** Quantité et date de chaque ligne affichée dans la fiche (champ « Date d'achat » des lignes, hors formulaire d'ajout). */
async function shownLines(page: Page) {
  return page.getByRole("dialog").locator("li").evaluateAll((rows) =>
    rows
      .map((row) => {
        const quantity = row.querySelector<HTMLInputElement>('input[inputmode="numeric"]');
        const date = row.querySelector<HTMLInputElement>('input[type="date"]');
        return quantity && date ? `${quantity.value}@${date.value || "sans date"}` : null;
      })
      .filter((line): line is string => line != null),
  );
}

test("fiche carte : des ajouts rapides du même exemplaire rejoignent une seule ligne datée", async ({ page, account, isMobile }) => {
  test.skip(isMobile, "formulaire d'ajout du bureau");
  // Catalogue local en lecture seule.
  const printing = await prisma.printing.findFirst({
    where: { language: "en", set: { code: { not: { startsWith: SEALED_SET_PREFIX } } } },
    select: { id: true },
  });
  test.skip(!printing, "Catalogue local vide : lancer `npm run import:cards` pour ce test.");
  // Latence d'un vrai réseau : les réponses arrivent pendant les clics suivants.
  await page.route("**/api/collection**", async (route) => {
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.fulfill({ response });
  });
  await page.goto(`/fr/cards?printing=${printing!.id}`);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await settle(page);
  const add = dialog.getByRole("button", { name: "Ajouter", exact: true });
  const seen: string[][] = [];
  const clicks = 8;
  for (let index = 0; index < clicks; index += 1) {
    // force : clic immédiat, sans attendre que le bouton soit réactivé (comme un doigt pressé).
    await add.click({ force: true });
    for (let step = 0; step < 4; step += 1) {
      seen.push(await shownLines(page));
      await page.waitForTimeout(50);
    }
  }
  for (let step = 0; step < 30; step += 1) {
    seen.push(await shownLines(page));
    await page.waitForTimeout(100);
  }

  // Compte de test supprimé par la fixture : ses lignes partent avec lui.
  const savedLines = () => prisma.collectionItem.findMany({ where: { userId: account.id }, select: { quantity: true, purchasedAt: true } });
  const totalOf = (saved: { quantity: number }[]) => saved.reduce((sum, line) => sum + line.quantity, 0);
  // Les ajouts partent un par un : les derniers arrivent en base après l'affichage. Un ajout perdu n'y arrive jamais.
  await expect.poll(async () => totalOf(await savedLines())).toBe(clicks);
  const lines = await savedLines();
  const total = totalOf(lines);
  expect(lines.map((line) => line.purchasedAt != null)).toEqual([true]);
  // Chaque ajout s'affiche aussitôt, un par un : ni ligne qui disparaît, ni quantité qui recule ou se fige
  // puis saute de plusieurs exemplaires d'un coup, ni ligne sans date.
  const quantities = seen.map((shown) => shown.reduce((sum, line) => sum + Number(line.split("@")[0]), 0));
  const irregular = quantities.findIndex((value, index) => index > 0 && (value < quantities[index - 1] || value > quantities[index - 1] + 1));
  expect({ irregular, undated: seen.filter((shown) => shown.some((line) => line.endsWith("sans date"))).length }, JSON.stringify(seen)).toEqual({
    irregular: -1,
    undated: 0,
  });
  expect(seen.at(-1)).toEqual([`${total}@${lines[0].purchasedAt!.toISOString().slice(0, 10)}`]);
});

test("fiche carte : la variation de prix défile derrière la barre d'ajout du téléphone", async ({ page, account, isMobile }) => {
  test.skip(!isMobile, "barre d'ajout du téléphone");
  void account;
  // Catalogue local en lecture seule : une impression dont le prix a bougé, pour afficher la variation.
  const prices = await prisma.price.findMany({
    where: { kind: "trend", source: { code: "cardmarket" }, previousAmount: { not: null }, printing: { isActive: true, language: "en" } },
    select: { printingId: true, amount: true, previousAmount: true },
    orderBy: { printingId: "asc" },
  });
  const moved = prices.find((price) => Math.abs(Number(price.amount) / Number(price.previousAmount) - 1) > 0.05);
  test.skip(!moved, "Aucun prix en mouvement dans le catalogue local.");
  await page.goto(`/fr/cards?printing=${moved!.printingId}`);
  const dialog = page.getByRole("dialog");
  const variation = dialog.locator('[aria-describedby$="-delta"]');
  await expect(variation).toBeVisible();
  await settle(page);

  // Pourcentage amené au milieu du bouton d'ajout, qui reste collé en bas de l'écran.
  const add = dialog.getByRole("button", { name: "Ajouter à ma collection" });
  await variation.evaluate((element, button) => {
    const middle = (target: Element) => target.getBoundingClientRect().top + target.getBoundingClientRect().height / 2;
    element.closest(".overflow-y-auto")!.scrollBy(0, middle(element) - middle(button));
  }, await add.elementHandle());
  await page.screenshot({ path: test.info().outputPath("barre-ajout.png") });
  const result = await variation.evaluate((element, button) => {
    const box = element.getBoundingClientRect();
    const bar = button.closest("form")!;
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return { underBar: box.top >= bar.getBoundingClientRect().top, barOnTop: bar.contains(top) };
  }, await add.elementHandle());
  expect(result).toEqual({ underBar: true, barOnTop: true });
});
