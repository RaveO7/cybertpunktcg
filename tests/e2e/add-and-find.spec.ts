import { prisma } from "@/lib/prisma";
import { expect, expectNoHorizontalScroll, settle, snap, test } from "./fixtures";

test("menu Ajouter : recherche dans toutes les extensions, import, fermeture par Échap", async ({ page, account }) => {
  void account;
  await page.goto("/fr/decks");
  await settle(page);
  const add = page.getByRole("banner").getByRole("button", { name: "Ajouter" });
  const sheet = page.getByRole("dialog", { name: "Ajouter des cartes" });
  await add.click();
  await expect(sheet).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, "ajouter-menu");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(add).toBeFocused();

  await add.click();
  await sheet.getByRole("searchbox", { name: "Chercher une carte" }).fill("Royce");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/fr\/cards\?.*q=Royce/);
  await expect(sheet).toHaveCount(0);
  await expect(page.locator("main article").first()).toContainText("Royce");

  await add.click();
  await sheet.getByRole("link", { name: /^Importer un fichier/ }).click();
  await expect(page).toHaveURL(/\/fr\/parametres\/donnees$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Données");

  await add.click();
  await sheet.getByRole("link", { name: /^Coller le lien/ }).click();
  await expect(page.getByRole("textbox", { name: "Lien d’une annonce" })).toBeFocused();
});

test("possession au-dessus de la grille : J'ai, Manque, Doubles", async ({ page, account }) => {
  const printings = await prisma.printing.findMany({
    where: { set: { code: "welcometonightcitybeta" } },
    orderBy: { collectorNumber: "asc" },
    take: 2,
  });
  const condition = await prisma.condition.findFirstOrThrow({ where: { code: "NM" } });
  await prisma.collectionItem.createMany({
    data: printings.map((printing, index) => ({ userId: account.id, printingId: printing.id, conditionId: condition.id, quantity: index + 1 })),
  });
  await page.goto("/fr/cards");
  await settle(page);
  const tabs = page.getByRole("group", { name: "Collection" });
  const count = page.locator("main").getByRole("status").filter({ hasText: /\d+ cartes?$/ });
  const total = Number((await count.innerText()).replace(/\D/g, ""));

  await tabs.getByRole("button", { name: "J’ai" }).click();
  await expect(count).toHaveText("2 cartes");
  await expect(page).toHaveURL(/collection=owned/);
  await tabs.getByRole("button", { name: "Doubles" }).click();
  await expect(count).toHaveText("1 carte");
  await tabs.getByRole("button", { name: "Manque" }).click();
  await expect(count).toHaveText(`${total - 2} cartes`);
  await expectNoHorizontalScroll(page);
  await snap(page, "cartes-possession");
});

test("tournois : le code en premier, règles et parcours débutant en bas de page", async ({ page, account }) => {
  void account;
  await page.goto("/fr/tournois");
  await settle(page);
  await expect(page.getByRole("textbox", { name: "Code du tournoi" })).toBeInViewport();
  await expectNoHorizontalScroll(page);
  await snap(page, "tournois-code");
  await page.getByRole("link", { name: "Parcours débutant" }).click();
  await expect(page).toHaveURL(/\/comment-jouer\?parcours=1$/);
  await expect(page.getByRole("button", { name: "Parcours débutant" }).first()).toHaveAttribute("aria-current", "page");
});

test("paramètres : liste puis page d'un sujet, retour à la liste", async ({ page, account }) => {
  await page.goto("/fr/parametres");
  await expect(page.getByRole("link", { name: /^Partager mon classeur/ })).toContainText("Désactivé");
  await settle(page);
  await snap(page, "parametres-liste");
  await page.getByRole("link", { name: /^Compte/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Compte");
  await expect(page.locator("main").getByText(account.email)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, "parametres-compte");
  await page.locator("main").getByRole("link", { name: "Paramètres" }).click();
  await expect(page).toHaveURL(/\/fr\/parametres$/);
});
