import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { expect, expectNoHorizontalScroll, settle, snap, test } from "./fixtures";

/**
 * Onglet Méta (cf. specs/decks/meta) : un deck méta créé pour le test (daté de 2099 pour passer en tête du
 * tri « Récents »), supprimé à la fin même en cas d'échec.
 */
async function withMetaDeck(run: (legends: { id: string; name: string; printingId: string }[]) => Promise<void>) {
  const suffix = randomBytes(4).toString("hex");
  const cards = await prisma.card.findMany({
    where: { cardType: "Legend", printings: { some: { isActive: true } } },
    select: { id: true, name: true, printings: { where: { isActive: true }, select: { id: true }, take: 1 } },
    orderBy: { id: "asc" },
    take: 3,
  });
  expect(cards).toHaveLength(3);
  const date = new Date("2099-01-01T00:00:00.000Z");
  const event = await prisma.metaEvent.create({
    data: { slug: `e2e-${suffix}`, kind: "tournament", name: `Tournoi E2E ${suffix}`, date, sourceUrl: `https://cyberpunk-tcg-sim.online/meta/e2e-${suffix}`, importedAt: date },
  });
  const deck = await prisma.metaDeck.create({
    data: {
      fingerprint: `e2e-${suffix}`,
      lastPlacedAt: date,
      appearanceCount: 1,
      cards: { create: [...cards.map((card) => ({ cardId: card.id, quantity: 1 })), { unknownName: "carte e2e", quantity: 2 }] },
      appearances: { create: { eventId: event.id, placement: 1 } },
    },
  });
  try {
    await run(cards.map((card) => ({ id: card.id, name: card.name, printingId: card.printings[0].id })));
  } finally {
    await prisma.metaDeck.deleteMany({ where: { id: deck.id } });
    await prisma.metaEvent.deleteMany({ where: { id: event.id } });
  }
}

test("deck méta : complétion, grisé et copie dans mes decks", async ({ page, account }) => {
  await withMetaDeck(async (legends) => {
    const condition = await prisma.condition.findFirstOrThrow({ where: { code: "NM" } });
    await prisma.collectionItem.create({ data: { userId: account.id, printingId: legends[0].printingId, conditionId: condition.id, quantity: 1 } });

    await page.goto("/fr/decks/meta");
    await settle(page);
    const card = page.getByRole("listitem").filter({ hasText: "1er · Tournoi" }).first();
    // 1 exemplaire possédé sur 5 (3 Legends + 2 cartes inconnues, comptées manquantes).
    await expect(card.getByRole("img", { name: /Possédé à 20/ })).toBeVisible();
    await expect(card.getByText("4 manquantes", { exact: true })).toBeVisible();
    await expect(card.getByText("2 cartes inconnues du catalogue")).toBeVisible();
    await expect(card.locator("[style*='grayscale(0.8)']")).toHaveCount(1);
    await expect(card.getByRole("link", { name: /1er · Tournoi/ })).toHaveAttribute("href", /cyberpunk-tcg-sim\.online\/meta\/e2e-/);
    await expectNoHorizontalScroll(page);

    await card.getByRole("button", { name: "Copier dans mes decks" }).click();
    await expect(card.getByRole("status")).toContainText("2 cartes inconnues non copiées.");
    const copies = await prisma.deck.findMany({ where: { userId: account.id }, select: { cards: { select: { cardId: true } } } });
    expect(copies.map((deck) => deck.cards.map((line) => line.cardId).sort())).toEqual([legends.map((legend) => legend.id).sort()]);

    // Mes decks : barre de complétion (1 sur 3).
    await card.getByRole("link", { name: "Ouvrir" }).click();
    await page.locator("[data-hides-page-header]").getByRole("link", { name: "Mes decks" }).click();
    await expect(page.getByRole("img", { name: /Possédé à 33/ })).toBeVisible();
  });
});

test("starter deck : fiche en français (collection vide), « Compléter ma collection » en Beta anglaise", async ({ page, account }) => {
  await page.goto("/fr/decks/meta/embracing-power");
  await settle(page);
  // Collection vide, app en français : tirage français du starter deck (pas le promo Alpha).
  await page.getByRole("button", { name: /Corpo Security/ }).first().click();
  const modal = page.getByRole("dialog");
  await expect(modal.getByRole("button", { name: /^Tirage affiché #014 · Embracing Power — Retail Starter Deck — FR/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();

  await page.getByRole("button", { name: "Compléter ma collection" }).click();
  const dialog = page.getByRole("dialog", { name: "Compléter ma collection" });
  await expect(dialog.getByText(/43 exemplaires manquants/)).toBeVisible();
  await expect(dialog.getByText("Retail · Français")).toBeVisible();
  await dialog.getByRole("button", { name: "Choisir la langue et l'édition" }).click();
  await expect(dialog.getByRole("button", { name: "Beta" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Anglais" }).click();
  // Starter deck : Beta par défaut dès que la langue le permet.
  await expect(dialog.getByText("Beta · Anglais")).toBeVisible();
  await snap(page, "deck-complete-dialog");
  await dialog.getByRole("button", { name: "Valider" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "43 exemplaires ajoutés" })).toBeVisible();

  const items = await prisma.collectionItem.findMany({
    where: { userId: account.id },
    select: { quantity: true, printing: { select: { set: { select: { code: true } } } } },
  });
  expect(items.reduce((sum, item) => sum + item.quantity, 0)).toBe(43);
  expect(new Set(items.map((item) => item.printing.set.code))).toEqual(new Set(["embracingpowerbetastarterdeck"]));
});

test.describe("visiteur", () => {
  test.use({ signedIn: false });

  test("l'onglet Méta se lit sans compte, sans complétion ni copie", async ({ page }) => {
    await withMetaDeck(async () => {
      await page.goto("/fr/decks/meta");
      await settle(page);
      const card = page.getByRole("listitem").filter({ hasText: "1er · Tournoi" }).first();
      await expect(card).toBeVisible();
      await expect(page.getByText("Connectez-vous pour voir ce qu’il vous manque.")).toBeVisible();
      await expect(card.getByRole("button", { name: "Copier dans mes decks" })).toHaveCount(0);
      await expect(card.getByRole("img", { name: /Possédé/ })).toHaveCount(0);
    });
  });

  test("page d'un deck : la carte survolée s'incline vers la souris", async ({ page, isMobile }) => {
    test.skip(isMobile, "Effet réservé à la souris");
    await page.goto("/fr/decks/meta/embracing-power");
    await settle(page);
    const button = page.getByRole("button", { name: /Corpo Security/ }).first();
    const surface = button.locator(".card-tilt");
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    if (!box) throw new Error("Carte introuvable");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    // Coin haut droit : penchée en arrière (rotateX > 0) et vers la droite (rotateY > 0).
    await page.mouse.move(box.x + box.width - 2, box.y + 2, { steps: 5 });
    const tilt = () => button.evaluate((element) => [element.style.getPropertyValue("--tilt-x"), element.style.getPropertyValue("--tilt-y")]);
    await expect.poll(async () => (await tilt()).map((value) => parseFloat(value) > 4)).toEqual([true, true]);
    await expect(surface).toHaveCSS("transform", /^matrix3d\(/);
    await page.mouse.move(0, 0);
    await expect.poll(tilt).toEqual(["0deg", "0deg"]);
  });

  test("page d'un deck : cartes par type, fiche d'une carte au clic", async ({ page }) => {
    // Historique des prix réservé aux comptes : la fiche d'un visiteur ne le demande pas (sinon 401).
    const historyRequests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/investment/history") historyRequests.push(request.url());
    });
    await withMetaDeck(async (legends) => {
      await page.goto("/fr/decks/meta");
      await settle(page);
      const card = page.getByRole("listitem").filter({ hasText: "1er · Tournoi" }).first();
      await card.getByRole("link", { name: /^Voir les cartes du deck/ }).click();
      await expect(page).toHaveURL(/\/fr\/decks\/meta\/[a-z0-9]+$/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("heading", { name: /Légendes/ })).toBeVisible();
      await expect(page.getByText("2 cartes inconnues du catalogue")).toBeVisible();
      await expectNoHorizontalScroll(page);

      await page.locator("section[aria-labelledby='deck-Legend'] button").first().click();
      // Fiche carte habituelle (CardModal) ; cartes triées par coût puis nom : on vérifie seulement que c'est une des Legends.
      const dialog = page.getByRole("dialog");
      const title = dialog.getByRole("heading", { level: 2 });
      const isLegendTitle = async () => {
        const text = (await title.textContent()) ?? "";
        expect(legends.some((legend) => text.includes(legend.name))).toBe(true);
        return text;
      };
      await expect(title).toBeVisible();
      const first = await isLegendTitle();
      await expect(dialog.getByRole("button", { name: "Carte précédente" })).toBeDisabled();
      await page.keyboard.press("ArrowRight");
      await expect(title).not.toHaveText(first);
      await isLegendTitle();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      expect(historyRequests).toEqual([]);
    });
  });

  test("mode Play : table de jeu, bascule de langue et fiche de jeu (cf. specs/decks/play)", async ({ page }) => {
    await withMetaDeck(async (legends) => {
      await page.goto("/fr/decks/meta");
      await settle(page);
      await page.getByRole("listitem").filter({ hasText: "1er · Tournoi" }).first().getByRole("link", { name: /^Voir les cartes du deck/ }).click();
      await expect(page).toHaveURL(/\/fr\/decks\/meta\/[a-z0-9]+$/);
      const pageTitle = page.getByRole("heading", { level: 1 });
      await expect(pageTitle).toBeVisible();
      const deckTitle = (await pageTitle.textContent()) ?? "";
      const play = page.getByRole("button", { name: "Play", exact: true });
      // Ouverture au clavier : sous WebKit un clic ne donne pas le focus au bouton, qui n'aurait rien à retrouver.
      await play.focus();
      await page.keyboard.press("Enter");

      // Table de jeu à la place de la page : les 3 Legends connues, les 2 cartes inconnues ignorées.
      await expect(page.getByRole("heading", { level: 1, name: deckTitle })).toBeVisible();
      await expect(play).toBeHidden();
      const legendCards = page.locator("section[aria-labelledby='play-Legend'] li button");
      await expect(legendCards).toHaveCount(3);
      await expect(page.getByRole("heading", { level: 2, name: /Legends/ })).toBeVisible();
      await expectNoHorizontalScroll(page);
      await snap(page, "deck-play-grid-en");

      // Anglais ↔ français par défaut ; la touche L bascule aussi.
      await page.getByRole("button", { name: "Afficher en Français" }).click();
      await expect(page.getByRole("button", { name: "Afficher en English" })).toBeVisible();
      await snap(page, "deck-play-grid-fr");
      await page.keyboard.press("l");
      await expect(page.getByRole("button", { name: "Afficher en Français" })).toBeVisible();

      // Fiche de jeu : carte voisine, puis Échap rend le focus à la carte affichée.
      await legendCards.first().focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog");
      const title = dialog.getByRole("heading", { level: 2 });
      await expect(title).toBeVisible();
      const first = (await title.textContent()) ?? "";
      expect(legends.some((legend) => first.includes(legend.name))).toBe(true);
      await expect(dialog.getByRole("button", { name: "Carte précédente" })).toBeDisabled();
      await snap(page, "deck-play-card");
      await page.keyboard.press("ArrowRight");
      await expect(title).not.toHaveText(first);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(legendCards.nth(1)).toBeFocused();
      // Cet Échap n'a fermé que la fiche : on reste en mode Play.
      await expect(page.getByRole("button", { name: "Quitter le mode Play" })).toBeVisible();

      // Paire réglée sur anglais ↔ allemand.
      await page.getByRole("button", { name: "Langues" }).click();
      await page.getByLabel("Autre langue").selectOption("de");
      await expect(page.getByRole("button", { name: "Afficher en Deutsch" })).toBeVisible();

      // Quitter : la page du deck revient, focus sur « Play ».
      await page.getByRole("button", { name: "Quitter le mode Play" }).click();
      await expect(page.getByRole("heading", { name: /Légendes/ })).toBeVisible();
      await expect(play).toBeFocused();
    });
  });

  test("page d'un starter deck", async ({ page }) => {
    await page.goto("/fr/decks/meta/the-heist");
    await expect(page.getByRole("heading", { level: 1, name: "The Heist" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Unités/ })).toBeVisible();

    // Mode Play depuis le bas de la page : en quittant, la page revient au même endroit.
    const main = page.locator("main#contenu");
    await main.evaluate((element) => element.scrollTo({ top: 600 }));
    const scrolled = await main.evaluate((element) => element.scrollTop);
    expect(scrolled).toBeGreaterThan(0);
    // dispatchEvent : click() ramènerait d'abord le bouton à l'écran, donc la page en haut.
    await page.getByRole("button", { name: "Play", exact: true }).dispatchEvent("click");
    // Échap quitte le mode Play comme son bouton.
    await expect(page.getByRole("button", { name: "Quitter le mode Play" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Quitter le mode Play" })).toBeHidden();
    await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBe(scrolled);
  });
});
