import type { Locator, Page } from "@playwright/test";
import { prisma } from "@/lib/prisma";
import { expect, settle, test } from "./fixtures";

/** Vrai clic souris (avec survol) au point donné d'un élément, sans viser le lien de la carte. */
async function mouseClick(page: Page, target: Locator, dx: (width: number) => number, dy: (height: number) => number) {
  // Clic par coordonnées : l'élément doit être au milieu de l'écran, hors de l'en-tête et de la barre
  // d'onglets fixes (filtres au-dessus des decks méta sur mobile).
  await target.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const box = await target.boundingBox();
  if (!box) throw new Error("élément introuvable");
  await page.mouse.click(box.x + dx(box.width), box.y + dy(box.height));
}

test("toute la carte d'un de mes decks ouvre l'éditeur", async ({ page, account }) => {
  const deck = await prisma.deck.create({ data: { userId: account.id, name: "Deck clic E2E" } });
  await page.goto("/fr/decks");
  await settle(page);
  // Haut de la carte (visuel des Legends) : le survol ne doit pas réduire la zone du lien « Modifier ».
  await mouseClick(page, page.getByRole("listitem").filter({ hasText: "Deck clic E2E" }), (w) => w / 2, () => 30);
  await expect(page).toHaveURL(new RegExp(`deck=${deck.id}`));
});

test.describe("visiteur", () => {
  test.use({ signedIn: false });

  test("toute la carte d'un deck méta ouvre sa page", async ({ page }) => {
    await page.goto("/fr/decks/meta");
    await settle(page);
    const link = page.getByRole("link", { name: /^Voir les cartes du deck/ }).first();
    // Noms des Legends (texte hors lien) : seul le visuel était cliquable avant.
    const names = page.getByRole("listitem").filter({ has: link }).first().getByRole("heading", { level: 2 });
    await mouseClick(page, names, () => 10, (h) => h / 2);
    await expect(page).toHaveURL(/\/fr\/decks\/meta\/[^/]+$/);
  });
});
