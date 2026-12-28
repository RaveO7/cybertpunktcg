import { prisma } from "@/lib/prisma";
import { BETA_SET_CODE, SEALED_SET_PREFIX } from "@/lib/reference-data";
import { expect, expectNoHorizontalScroll, settle, snap, test } from "./fixtures";

test("une carte de la collection apparaît sur le tableau de bord", async ({ page, account }) => {
  // Catalogue local en lecture seule : une impression anglaise existante (langue par défaut du tableau).
  const printing =
    (await prisma.printing.findFirst({ where: { language: "en", set: { code: BETA_SET_CODE } } })) ??
    (await prisma.printing.findFirst({ where: { language: "en", set: { code: { not: { startsWith: SEALED_SET_PREFIX } } } } }));
  const condition = await prisma.condition.findFirst({ where: { code: "NM" } });
  test.skip(!printing || !condition, "Catalogue local vide : lancer `npm run import:cards` pour ce test.");

  // Ligne du compte de test : supprimée avec lui.
  await prisma.collectionItem.create({
    data: { userId: account.id, printingId: printing!.id, conditionId: condition!.id, quantity: 1 },
  });

  await page.goto("/fr");
  const uniques = page
    .getByText("Cartes uniques", { exact: true })
    .locator("xpath=ancestor::*[contains(@class, 'flex-col')][1]");
  await expect(uniques.locator(".text-yellow")).toHaveText("1");
  await expectNoHorizontalScroll(page);
  await snap(page, "collection-tableau-de-bord");
});

test("fiche carte ouverte : la barre du bas mène directement à une autre section", async ({ page, account, isMobile }) => {
  test.skip(!isMobile, "barre du bas : téléphone seulement");
  void account;
  await page.goto("/fr/cards");
  await settle(page);
  await page.locator("[data-card-id] > button").first().tap();
  await expect(page.getByRole("dialog")).toBeVisible();

  // Le reste de la page est inerte, mais pas la barre de navigation du bas.
  const nav = page.getByRole("navigation", { name: "Sections" });
  expect(await nav.evaluate((element) => element.closest("[inert]") === null)).toBe(true);
  await nav.getByRole("link", { name: "Decks" }).tap();
  await expect(page).toHaveURL(/\/fr\/decks/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("lien direct vers une carte : la fiche s'ouvre (code chargé à la demande)", async ({ page, account }) => {
  void account;
  // Catalogue local en lecture seule.
  const printing = await prisma.printing.findFirst({
    where: { language: "en", set: { code: { not: { startsWith: SEALED_SET_PREFIX } } } },
    select: { id: true },
  });
  test.skip(!printing, "Catalogue local vide : lancer `npm run import:cards` pour ce test.");
  await page.goto(`/fr/cards?printing=${printing!.id}`);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { level: 2 })).not.toBeEmpty();
});

test("recherche : une faute de frappe trouve quand même la carte", async ({ page, account }) => {
  void account;
  await page.goto("/fr/cards");
  await settle(page);
  await expect(page.locator("main [aria-busy=true]")).toHaveCount(0, { timeout: 30_000 });
  await page.getByRole("searchbox", { name: "Rechercher" }).fill("strretkid");
  await expect(page.getByRole("button", { name: /^V Streetkid/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Adam Smasher/ })).toHaveCount(0);
});

test("mode ajout : la tuile affiche le nombre d'exemplaires déjà possédés", async ({ page, account }) => {
  void account;
  await page.goto("/fr/cards");
  await settle(page);
  const tile = page.locator("[data-card-id]").first();
  const printingId = await tile.getAttribute("data-card-id");
  // Compte de test supprimé par la fixture : la ligne de collection part avec lui.
  const response = await page.request.post("/api/collection", { data: { printingId, quantity: 3 } });
  expect(response.ok()).toBeTruthy();
  await page.reload();
  await settle(page);
  const owned = page.locator(`[data-card-id="${printingId}"]`).getByText("×3", { exact: true });
  await expect(owned).toHaveCount(0);
  await page.getByRole("button", { name: "Sélectionner", exact: true }).first().click();
  await expect(owned).toBeVisible();
  // +1 à la sélection : le badge compte déjà l'exemplaire en attente.
  await page.locator(`[data-card-id="${printingId}"]`).getByRole("button", { name: /^Ajouter un exemplaire/ }).first().click();
  await expect(page.locator(`[data-card-id="${printingId}"]`).getByText("×4", { exact: true })).toBeVisible();
  await snap(page, "cards-add-mode-owned");
});

test("filtre choisi dans le tiroir : les cartes suivent toujours le défilement", async ({ page, account, isMobile }) => {
  test.skip(!isMobile, "tiroir de filtres : téléphone et tablette seulement");
  void account;
  await page.goto("/fr/cards");
  await settle(page);
  await page.getByRole("button", { name: "Filtres", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Filtres" });
  // Le tiroir bloque le défilement de la page pendant que la liste change de longueur.
  const closeButton = drawer.getByRole("button", { name: /^[\d\s]+ cartes?$/ });
  const before = await closeButton.innerText();
  await drawer.getByRole("button", { name: "Unit", exact: true }).click();
  await expect(closeButton).not.toHaveText(before);
  await closeButton.click();
  await expect(drawer).toHaveCount(0);

  // Bas de la liste : bien au-delà des rangées rendues d'avance.
  const main = page.locator("main");
  await main.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
  await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBeGreaterThan(5_000);
  await expect(page.locator("[data-card-id]").last()).toBeInViewport();
});
