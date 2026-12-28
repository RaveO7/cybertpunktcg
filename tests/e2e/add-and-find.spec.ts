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

test("− et + sur une carte : enregistrés sans mode, annulables, fiche ouverte si l'achat est à choisir", async ({ page, account }) => {
  // Latence d'un vrai réseau : la quantité affichée ne doit pas l'attendre.
  await page.route("**/api/collection**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await page.goto("/fr/cards");
  await settle(page);
  const tile = page.locator("[data-card-id]").first();
  const printingId = (await tile.getAttribute("data-card-id"))!;
  const plus = tile.getByRole("button", { name: /^Ajouter un exemplaire de/ });
  const minus = tile.getByRole("button", { name: /^Retirer un exemplaire de/ });
  const quantity = async () => (await prisma.collectionItem.aggregate({ where: { userId: account.id, printingId }, _sum: { quantity: true } }))._sum.quantity ?? 0;
  const status = page.getByRole("status");

  await expect(minus).toHaveAttribute("aria-disabled", "true");
  await plus.click();
  await plus.click();
  await plus.click();
  await expect(tile.getByRole("button", { name: /\b3 exemplaires/ })).toBeVisible({ timeout: 400 });
  await expect(status.filter({ hasText: "3 exemplaires ajoutés" })).toBeVisible();
  await expect.poll(quantity).toBe(3);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await snap(page, "cartes-moins-plus");

  await minus.click();
  await expect(tile.getByRole("button", { name: /\b2 exemplaires/ })).toBeVisible();
  await expect(status.filter({ hasText: "1 exemplaire retiré" })).toBeVisible();
  await expect.poll(quantity).toBe(2);
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(tile.getByRole("button", { name: /\b3 exemplaires/ })).toBeVisible();
  await expect.poll(quantity).toBe(3);

  // Deux achats à des prix différents : − ouvre la fiche au lieu de choisir à la place de l'utilisateur.
  const condition = await prisma.condition.findFirstOrThrow({ where: { code: "NM" } });
  await prisma.collectionItem.deleteMany({ where: { userId: account.id } });
  await prisma.collectionItem.createMany({
    data: ["5.00", "9.00"].map((purchasePrice) => ({ userId: account.id, printingId, conditionId: condition.id, quantity: 1, purchasePrice, purchaseCurrency: "EUR" })),
  });
  await page.reload();
  await settle(page);
  await minus.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await quantity()).toBe(2);
});

test("sélection multiple : plusieurs cartes ajoutées d'un coup, sans que la grille bouge", async ({ page, account }) => {
  await page.goto("/fr/cards");
  await settle(page);
  const height = async () => (await page.locator("[data-card-id]").nth(1).boundingBox())!.height;
  const before = await height();
  await page.getByRole("button", { name: "Sélectionner", exact: true }).click();
  expect(Math.abs((await height()) - before)).toBeLessThanOrEqual(1);
  for (const index of [0, 1, 2]) {
    await page.locator("[data-card-id]").nth(index).getByRole("button", { name: /^Ajouter un exemplaire de/ }).first().click();
  }
  await snap(page, "cartes-selection");
  await page.getByRole("button", { name: "Ajouter la sélection" }).click();
  await expect.poll(() => prisma.collectionItem.count({ where: { userId: account.id } })).toBe(3);
  await expect(page.locator("[data-card-id]").first().getByRole("button", { name: /^Retirer un exemplaire de/ })).toHaveAttribute("aria-disabled", "false");
});

test("menu Ajouter : la page ouverte par un lien reste ouverte, même préchargée", async ({ page, account }) => {
  void account;
  await page.goto("/fr/cards");
  await settle(page);
  // La première ouverture précharge la page ; les suivantes l'affichent avant la fermeture de la feuille.
  for (let visit = 0; visit < 3; visit += 1) {
    await page.getByRole("banner").getByRole("button", { name: "Ajouter" }).click();
    await page.getByRole("dialog", { name: "Ajouter des cartes" }).getByRole("link", { name: /^Importer un fichier/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Données");
    // Un « retour » lancé par la fermeture arriverait dans ce délai.
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/\/fr\/parametres\/donnees$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/fr\/cards/);
    await settle(page);
  }
});
