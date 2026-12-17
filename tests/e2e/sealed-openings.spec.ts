import { prisma } from "@/lib/prisma";
import { expect, settle, snap, test } from "./fixtures";

test("produit scellé : ouvrir un booster avec son contenu, le voir au journal, puis annuler", async ({ page, account }) => {
  // Catalogue local en lecture seule ; la ligne de collection appartient au compte de test (supprimée avec lui).
  const booster = await prisma.printing.findFirst({
    where: { language: "en", isActive: true, card: { canonicalName: "Welcome to Night City - Retail Booster" } },
    select: { id: true, localizedName: true },
  });
  // Cartes du booster : la fiche d'ouverture ne propose que celles de son extension.
  const candidates = await prisma.printing.findMany({
    where: { language: "en", isActive: true, set: { code: "welcometonightcityretail" } },
    select: { id: true, localizedName: true, card: { select: { canonicalName: true } } },
    orderBy: { id: "asc" },
    take: 50,
  });
  // Deux cartes de noms différents : la recherche par nom désigne bien deux cartes distinctes.
  const titleOf = (printing: (typeof candidates)[number]) => printing.localizedName || printing.card.canonicalName;
  const pulls = candidates.filter((printing, index) => candidates.findIndex((other) => titleOf(other) === titleOf(printing)) === index).slice(0, 2);
  test.skip(!booster || pulls.length < 2, "Catalogue local sans scellé ni cartes.");
  const nm = await prisma.condition.findUniqueOrThrow({ where: { code: "NM" } });
  await prisma.collectionItem.create({
    data: {
      userId: account.id,
      printingId: booster!.id,
      conditionId: nm.id,
      quantity: 1,
      purchasePrice: "5",
      purchaseCurrency: "EUR",
      purchasedAt: new Date(Date.UTC(2026, 0, 1)),
    },
  });

  await page.goto(`/fr/cards?printing=${booster!.id}`);
  const card = page.getByRole("dialog").first();
  await expect(card).toBeVisible();
  await settle(page);
  await card.getByRole("button", { name: /Ouvrir un exemplaire de la ligne NM/ }).click();

  // Mise en scène : le produit arrive au centre, puis s'ouvre en trois touches.
  const product = page.getByRole("button", { name: /: encore 3 touches$/ });
  await expect(product).toBeVisible();
  await expect(page.getByRole("button", { name: "Passer" })).toBeVisible();
  // L'indication n'apparaît qu'une fois le produit arrivé ; il bouge ensuite sans cesse (force : pas d'attente de stabilité).
  await expect(page.getByText("Touchez pour ouvrir")).toHaveCSS("opacity", "1");
  await snap(page, "ouverture-animation");
  await product.click({ force: true });
  await page.getByRole("button", { name: /: encore 2 touches$/ }).click({ force: true });
  await page.getByRole("button", { name: /: encore 1 touche$/ }).click({ force: true });

  // Page d'ouverture : l'explorateur de la page Cartes en mode ajout, réduit aux cartes du booster.
  await expect(page).toHaveURL(/\/fr\/ouverture\//);
  await expect(page.getByRole("heading", { name: /^Ouvrir : / })).toBeVisible();
  const search = page.getByRole("searchbox").first();
  // Toucher une tuile en note un exemplaire.
  const tile = page.locator("[data-card-id]").first();
  for (const pull of pulls) {
    await search.fill(titleOf(pull));
    await tile.locator(":scope > button").click();
  }
  // Un exemplaire de plus puis de moins (badge − / + en haut de la tuile) : il en reste un.
  await tile.getByRole("button", { name: /^Ajouter un exemplaire de / }).last().click();
  await tile.getByRole("button", { name: /^Retirer un exemplaire de / }).click();
  await expect(page.getByRole("status").filter({ hasText: /2 exemplaires/ })).toBeVisible();
  await snap(page, "ouverture-page");
  await page.getByRole("button", { name: "Valider l’ouverture" }).click();

  const finish = page.getByRole("dialog", { name: /^Ouvrir :/ });
  await expect(finish.getByRole("checkbox", { name: /Ajouter ces cartes à ma collection/ })).toBeChecked();
  await snap(page, "ouverture-validation");
  await finish.getByRole("button", { name: "Marquer comme ouvert" }).click();

  // Retour à la fiche du produit.
  await expect(page).toHaveURL(new RegExp(`printing=${booster!.id}`));
  await expect(card.getByText(/^Ouvert le/)).toBeVisible();
  await expect(card.getByText("2 cartes")).toBeVisible();
  await card.getByRole("heading", { name: "Ouvertures" }).scrollIntoViewIfNeeded();
  await snap(page, "ouverture-fiche");
  expect(await prisma.sealedOpening.count({ where: { userId: account.id } })).toBe(1);
  expect(await prisma.collectionItem.count({ where: { userId: account.id, printingId: { not: booster!.id } } })).toBe(2);
  expect(await prisma.collectionItem.count({ where: { userId: account.id, printingId: booster!.id } })).toBe(0);

  await page.goto("/fr/investissement");
  const journal = page.getByRole("region", { name: "Journal des ouvertures" });
  await expect(journal).toBeVisible();
  await expect(journal.getByText("5,00 €").filter({ visible: true })).toBeVisible();
  await settle(page);
  await snap(page, "ouverture-investissement");

  await page.goto(`/fr/cards?printing=${booster!.id}`);
  await settle(page);
  page.once("dialog", (confirm) => void confirm.accept());
  await page.getByRole("dialog").first().getByRole("button", { name: /^Annuler l’ouverture du/ }).click();
  await expect(page.getByText(/Ouverture annulée/)).toBeVisible();
  expect(await prisma.sealedOpening.count({ where: { userId: account.id } })).toBe(0);
  const back = await prisma.collectionItem.findFirst({ where: { userId: account.id, printingId: booster!.id } });
  expect(back?.purchasePrice?.toString()).toBe("5");
  // Les cartes obtenues restent dans la collection.
  expect(await prisma.collectionItem.count({ where: { userId: account.id, printingId: { not: booster!.id } } })).toBe(2);

  // « Passer » mène aussi à la page ; animations réduites : la page directement.
  const openLine = page.getByRole("dialog").first().getByRole("button", { name: /Ouvrir un exemplaire de la ligne NM/ });
  await openLine.click();
  await page.getByRole("button", { name: "Passer" }).click();
  await expect(page).toHaveURL(/\/fr\/ouverture\//);
  await page.getByRole("link", { name: "Retour à la fiche" }).click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openLine.click();
  await expect(page).toHaveURL(/\/fr\/ouverture\//);
  await expect(page.getByText("Touchez pour ouvrir")).toHaveCount(0);
});
