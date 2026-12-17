import { prisma } from "@/lib/prisma";
import { expect, expectNoHorizontalScroll, settle, snap, test } from "./fixtures";

/** Une carte jouable (tirage actif) du deck principal, selon sa couleur et son coût. */
async function mainCard(color: string, cost: { equals: number } | { not: number }) {
  const card = await prisma.card.findFirst({
    where: { color, cost, cardType: { in: ["Unit", "Gear", "Program"] }, printings: { some: { isActive: true } } },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  expect(card).not.toBeNull();
  return card!.id;
}

test("la vue d'un deck se regroupe et se filtre par couleur et par coût", async ({ page, account }) => {
  const legends = await prisma.card.findMany({
    where: { cardType: "Legend", cost: null, printings: { some: { isActive: true } } },
    select: { id: true },
    orderBy: { id: "asc" },
    take: 3,
  });
  expect(legends).toHaveLength(3);
  const redFour = await mainCard("Red", { equals: 4 });
  const redOther = await mainCard("Red", { not: 4 });
  const greenFour = await mainCard("Green", { equals: 4 });
  // Le deck part avec le compte de test (suppression en cascade).
  const deck = await prisma.deck.create({
    data: {
      userId: account.id,
      name: "Deck filtres",
      cards: { create: [...legends.map((card) => card.id), redFour, redOther, greenFour].map((cardId) => ({ cardId, quantity: 1 })) },
    },
  });

  await page.goto(`/fr/decks?deck=${deck.id}`);
  await settle(page);
  const filters = page.getByRole("group", { name: "Filtrer les cartes du deck" });
  const tiles = page.getByRole("region", { name: "Deck" }).getByRole("button", { name: /^Voir / });
  await expect(tiles).toHaveCount(6);

  // Composition : part de chaque type parmi les 3 cartes du deck (Legends exclues), visible d'emblée ;
  // affiliations repliées jusqu'au clic.
  const composition = page.getByRole("region", { name: "Composition" });
  await expect(composition.getByText("Unit", { exact: true })).toBeVisible();
  await expect(composition.getByText(/^100\s%$/)).toBeVisible();
  const affiliations = composition.locator("details");
  await expect(affiliations.getByText("Corpo", { exact: true })).toBeHidden();
  await affiliations.getByText("Affiliations").click();
  await expect(affiliations.getByText("Corpo", { exact: true })).toBeVisible();
  await composition.scrollIntoViewIfNeeded();
  await snap(page, "deck-vue-composition");

  // Coût 4 (les Legends n'ont pas de coût), puis rouge ET coût 4 : une seule carte.
  await filters.getByRole("button", { name: "Coût 4" }).click();
  await expect(tiles).toHaveCount(2);
  await filters.getByRole("button", { name: "Red", exact: true }).click();
  await expect(tiles).toHaveCount(1);
  await expect(page.getByText("1 / 6 cartes")).toBeVisible();

  // La courbe de coût suit le même filtre : sa colonne 4 est cochée, un clic la décoche.
  const curveFour = page.getByRole("button", { name: /^Coût 4 : 2 carte/ });
  await expect(curveFour).toHaveAttribute("aria-pressed", "true");
  await curveFour.click();
  await expect(filters.getByRole("button", { name: "Coût 4" })).toHaveAttribute("aria-pressed", "false");
  await expect(tiles).not.toHaveCount(1);

  await page.getByRole("button", { name: "Tout afficher" }).click();
  await page.getByRole("group", { name: "Organiser par" }).getByRole("button", { name: "Couleur" }).click();
  await expect(page.getByRole("heading", { name: /^Red/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Green/ })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, "deck-vue-par-couleur");

  await filters.getByRole("button", { name: "Coût 4" }).click();
  await snap(page, "deck-vue-filtre-cout");
});
