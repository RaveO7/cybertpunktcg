import type { BrowserContext, Page } from "@playwright/test";
import { prisma } from "@/lib/prisma";
import { COUNTRY_COOKIE } from "@/lib/i18n/geo-locale";
import { expect, expectNoHorizontalScroll, settle, snap, test } from "./fixtures";

/**
 * Monnaie d'affichage : automatique selon le pays (cookie posé par le proxy en production), choix manuel
 * prioritaire et gardé sur le compte. Les exemplaires créés appartiennent au compte du test, supprimé à la fin.
 */

/** Deux impressions cotées sur TCGplayer dans le catalogue local (lecture seule). */
async function tcgplayerPrintings() {
  const prices = await prisma.price.findMany({
    where: { source: { code: "tcgplayer" }, amount: { gt: 0 }, printing: { language: "en" } },
    select: { printingId: true },
    orderBy: { printingId: "asc" },
    take: 2,
  });
  return prices.map((price) => price.printingId);
}

async function seedCollection(userId: string, printingIds: string[]) {
  const condition = await prisma.condition.findFirstOrThrow({ where: { code: "NM" } });
  for (const printingId of printingIds) {
    await prisma.collectionItem.create({
      data: { userId, printingId, conditionId: condition.id, quantity: 1, purchasePrice: 1.5, purchaseCurrency: "EUR" },
    });
  }
}

async function setCountry(context: BrowserContext, baseURL: string | undefined, country: string) {
  await context.addCookies([{ name: COUNTRY_COOKIE, value: country, url: baseURL }]);
}

async function ready(page: Page, path: string) {
  await page.goto(path);
  await settle(page);
  await expect(page.locator("main [aria-busy=true]")).toHaveCount(0, { timeout: 30_000 });
}

test("pays US : prix TCGplayer en dollars, lien TCGplayer, réglage en automatique", async ({ page, context, baseURL, account }) => {
  const printingIds = await tcgplayerPrintings();
  test.skip(printingIds.length < 2, "Pas de prix TCGplayer locaux : lancer `npx tsx scripts/import-prices.ts`.");
  await seedCollection(account.id, printingIds);
  await setCountry(context, baseURL, "US");

  await ready(page, "/fr/investissement");
  await expect(page.locator("main").getByText(/\$/).first()).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, "monnaie-investissement-usd");

  await ready(page, "/fr");
  await expect(page.locator("main").getByText(/\$/).first()).toBeVisible();
  await snap(page, "monnaie-tableau-de-bord-usd");

  await page.goto(`/fr/cards?printing=${printingIds[0]}`);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await settle(page);
  await expect(dialog.getByText(/\$/).first()).toBeVisible();
  await snap(page, "monnaie-fiche-usd");

  await ready(page, "/fr/parametres/affichage");
  const select = page.getByRole("combobox", { name: "Monnaie" });
  await expect(select).toHaveValue("auto");
  await expect(select.locator("option[value=auto]")).toHaveText("Automatique (USD)");
});

test("choix manuel : prioritaire sur le pays et gardé sur le compte", async ({ page, context, baseURL, account }) => {
  const printingIds = await tcgplayerPrintings();
  test.skip(printingIds.length < 2, "Pas de prix TCGplayer locaux : lancer `npx tsx scripts/import-prices.ts`.");
  await seedCollection(account.id, printingIds);
  await setCountry(context, baseURL, "FR");

  await ready(page, "/fr/parametres/affichage");
  const select = page.getByRole("combobox", { name: "Monnaie" });
  await expect(select.locator("option[value=auto]")).toHaveText("Automatique (EUR)");
  const saved = page.waitForResponse((response) => response.url().includes("/api/auth/account") && response.request().method() === "PATCH");
  await select.selectOption("USD");
  expect((await saved).ok()).toBe(true);
  await expect.poll(async () => (await prisma.user.findUnique({ where: { id: account.id }, select: { currency: true } }))?.currency).toBe("USD");
  await snap(page, "monnaie-reglages-usd");

  // Le choix du compte s'applique sans préférence locale (autre navigateur).
  await page.evaluate(() => localStorage.clear());
  await ready(page, "/fr/investissement");
  await expect(page.locator("main").getByText(/\$/).first()).toBeVisible();

  await ready(page, "/fr/parametres/affichage");
  const reset = page.waitForResponse((response) => response.url().includes("/api/auth/account") && response.request().method() === "PATCH");
  await select.selectOption("auto");
  expect((await reset).ok()).toBe(true);
  await expect.poll(async () => (await prisma.user.findUnique({ where: { id: account.id }, select: { currency: true } }))?.currency).toBe(null);
  await ready(page, "/fr/investissement");
  await expect(page.locator("main").getByText(/€/).first()).toBeVisible();
  await snap(page, "monnaie-investissement-eur");
});
