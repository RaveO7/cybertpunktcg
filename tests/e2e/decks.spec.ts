import { prisma } from "@/lib/prisma";
import { expect, expectNoHorizontalScroll, settle, snap, test } from "./fixtures";
import { requireRunId, runClientIp } from "./setup/paths";

test("un deck créé par l'interface apparaît dans la liste", async ({ page, account }) => {
  void account;
  await page.goto("/fr/decks");
  await expect(page.getByRole("heading", { name: "Decks", exact: true })).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Le deck est créé tout de suite et ouvert dans l'éditeur ; il part avec le compte.
  await page.getByRole("button", { name: "Nouveau deck" }).click();
  await expect(page).toHaveURL(/[?&]deck=/);
  const deckId = new URL(page.url()).searchParams.get("deck");
  expect(deckId).toBeTruthy();
  await expectNoHorizontalScroll(page);
  await snap(page, "decks-editeur");

  // Lien de retour de l'éditeur : l'onglet « Mes decks » de la page, masqué sous l'éditeur, porte le même nom
  // et reste visible tant que l'éditeur n'est pas affiché.
  await page.locator("[data-hides-page-header]").getByRole("link", { name: "Mes decks" }).click();
  await expect(page.locator(`a[href*="deck=${deckId}"]`)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, "decks-liste");
});

test("une modification de deck n'est pas perdue si l'on quitte la page aussitôt", async ({ page, account }) => {
  await page.goto("/fr/decks");
  await settle(page);
  await page.getByRole("button", { name: "Nouveau deck" }).click();
  await page.waitForURL(/deck=/);
  await settle(page);
  await page.getByRole("button", { name: "Ajouter un exemplaire de V: Streetkid" }).click();
  // Départ avant la fin du délai de 600 ms : seul l'envoi au « pagehide » peut l'enregistrer.
  await page.goto("about:blank");
  await expect
    .poll(() => prisma.deckCard.count({ where: { deck: { userId: account.id } } }), { timeout: 10_000 })
    .toBe(1);
});

/** Trois Legends ayant au moins un tirage actif (un exemplaire de chacune par deck). */
async function legendCards() {
  const cards = await prisma.card.findMany({
    where: { cardType: "Legend", printings: { some: { isActive: true } } },
    select: { id: true, printings: { where: { isActive: true }, select: { id: true }, take: 1 } },
    orderBy: { id: "asc" },
    take: 3,
  });
  expect(cards).toHaveLength(3);
  return cards;
}

test("la liste des decks ne charge le catalogue que pour résumer des decks", async ({ page, account }) => {
  const catalogRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/catalog") catalogRequests.push(request.url());
  });
  // Première visite (session vérifiée par l'application), puis rechargement (session mémorisée : script
  // du <head>) : sans deck, le catalogue n'est demandé ni par l'un ni par l'autre.
  await page.goto("/fr/decks");
  await expect(page.getByText("Aucun deck pour l’instant")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Aucun deck pour l’instant")).toBeVisible();
  await settle(page);
  expect(catalogRequests).toEqual([]);

  // En quittant la liste, le catalogue arrive pour les autres écrans.
  await page.getByRole("link", { name: "Cartes" }).first().click();
  await expect.poll(() => catalogRequests.length).toBeGreaterThan(0);

  // Avec un deck, le résumé (Legends) arrive avec le catalogue demandé par l'écran.
  const cards = await legendCards();
  await prisma.deck.create({
    data: { userId: account.id, name: "Deck résumé", cards: { create: cards.map((card) => ({ cardId: card.id, quantity: 1 })) } },
  });
  await page.goto("/fr/decks");
  const summary = page.getByRole("listitem").filter({ hasText: "Deck résumé" });
  await expect(summary).toBeVisible();
  await expect(summary.getByText("Aucune Legend")).toHaveCount(0);
});

/** Une carte Unit légale ayant un tirage actif (sideboard). */
function unitCard() {
  return prisma.card.findFirstOrThrow({
    where: { cardType: "Unit", legality: { not: "not-legal" }, printings: { some: { isActive: true } } },
    select: { id: true, name: true, subname: true },
    orderBy: { id: "asc" },
  });
}

test("sideboard : ajout depuis la fiche, 3 exemplaires au plus avec le deck, manquantes à part", async ({ page, account }) => {
  const unit = await unitCard();
  const label = unit.subname ? `${unit.name}: ${unit.subname}` : unit.name;
  const deck = await prisma.deck.create({
    data: { userId: account.id, name: "Deck sideboard", cards: { create: [{ cardId: unit.id, quantity: 2 }] } },
  });
  await page.goto(`/fr/decks?deck=${deck.id}`);
  await settle(page);
  await page.getByRole("button", { name: "Modifier", exact: true }).click();
  const sideboard = page.getByRole("region", { name: "Sideboard", exact: true });
  await expect(sideboard.getByText("Sideboard · 0/7")).toBeVisible();

  await page.getByRole("complementary", { name: "Deck" }).getByRole("button", { name: `Voir ${label}` }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: `Ajouter un exemplaire de ${label} au sideboard` }).click();
  // 2 dans le deck + 1 dans le sideboard : plus aucun exemplaire possible, ni d'un côté ni de l'autre.
  await expect(dialog.getByRole("button", { name: `Ajouter un exemplaire de ${label} au sideboard` })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: `Ajouter un exemplaire de ${label}`, exact: true })).toBeDisabled();
  await dialog.getByRole("button", { name: "Fermer" }).click();

  await expect(sideboard.getByText("Sideboard · 1/7")).toBeVisible();
  await expect(page.getByText("Sideboard à acheter · 1")).toBeVisible();
  await expect
    .poll(() => prisma.deckSideboardCard.findMany({ where: { deckId: deck.id }, select: { cardId: true, quantity: true } }), { timeout: 10_000 })
    .toEqual([{ cardId: unit.id, quantity: 1 }]);
  await expectNoHorizontalScroll(page);
  await page.getByText("Sideboard à acheter · 1").scrollIntoViewIfNeeded();
  await snap(page, "deck-sideboard");

  await page.getByRole("button", { name: "Exporter" }).click();
  await expect(page.getByRole("textbox").filter({ hasText: "Sideboard:" })).toHaveValue(`2 ${label}\n\nSideboard:\n1 ${label}`);
});

test("les cartes manquantes s'ajoutent à la liste de souhaits en une fois", async ({ page, account }) => {
  const cards = await legendCards();
  const deck = await prisma.deck.create({
    data: { userId: account.id, name: "Deck manquantes", cards: { create: cards.map((card) => ({ cardId: card.id, quantity: 1 })) } },
  });
  await page.goto(`/fr/decks?deck=${deck.id}`);
  await settle(page);
  // Vue du deck : ses 3 cartes seulement, chacune marquée comme manquante (collection vide).
  const grid = page.getByRole("region", { name: "Deck", exact: true });
  await expect(grid.getByRole("button", { name: /^Voir / })).toHaveCount(3);
  await expect(grid.getByText("1 manquante", { exact: true })).toHaveCount(3);
  const button = page.getByRole("button", { name: "Ajouter les manquantes à ma liste de souhaits" });

  // Échec réseau : message d'erreur, aucune ligne ajoutée.
  await page.route("**/api/wishlist/bulk", (route) => route.abort());
  await button.click();
  await expect(page.getByRole("alert").filter({ hasText: /./ })).toBeVisible();
  expect(await prisma.wishlistItem.count({ where: { userId: account.id } })).toBe(0);
  await page.unroute("**/api/wishlist/bulk");

  await button.click();
  await expect(page.getByRole("status").filter({ hasText: "3 ajoutées, 0 déjà présente" })).toBeVisible();
  expect(await prisma.wishlistItem.count({ where: { userId: account.id } })).toBe(3);

  // Relancer conserve les lignes existantes et leur prix cible.
  const kept = await prisma.wishlistItem.findFirstOrThrow({ where: { userId: account.id } });
  await prisma.wishlistItem.update({ where: { id: kept.id }, data: { targetPrice: "1.50", notes: "garder" } });
  await button.click();
  await expect(page.getByRole("status").filter({ hasText: "0 ajoutée, 3 déjà présentes" })).toBeVisible();
  const after = await prisma.wishlistItem.findUniqueOrThrow({ where: { id: kept.id } });
  expect([after.targetPrice?.toString(), after.notes]).toEqual(["1.5", "garder"]);
});

test("acheter les manquantes sans identifiant CardNexus : liste copiée et Cart Wizard ouvert", async ({ page, account, context }) => {
  const cards = await legendCards();
  const deck = await prisma.deck.create({
    data: { userId: account.id, name: "Deck achat", cards: { create: cards.map((card) => ({ cardId: card.id, quantity: 1 })) } },
  });
  const names = await prisma.card.findMany({ where: { id: { in: cards.map((card) => card.id) } }, select: { canonicalName: true } });
  // Pas de sortie vers CardNexus pendant le test ; presse-papiers simulé (WebKit n'en donne pas l'accès).
  await context.route("https://cardnexus.com/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>Cart Wizard</title>" }));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => void ((window as unknown as { copied: string }).copied = text) },
    });
  });
  await page.goto(`/fr/decks?deck=${deck.id}`);
  await settle(page);
  const popup = context.waitForEvent("page");
  const measured = page.waitForRequest((request) => request.url().endsWith("/api/stats/outbound"));
  await page.getByRole("button", { name: "Acheter les cartes manquantes" }).click();
  expect((await popup).url()).toBe("https://cardnexus.com/cart-wizard");
  // Clic d'achat mesuré, sans carte ni deck (cf. specs/site/outbound-clicks).
  expect((await measured).postDataJSON()).toEqual({ placement: "deck", locale: "fr" });
  await expect(page.getByRole("status").filter({ hasText: "Liste copiée" })).toBeVisible();
  const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(copied.split("\n").sort()).toEqual(names.map((card) => `1 ${card.canonicalName}`).sort());
  await snap(page, "deck-acheter-manquantes");
});

test("acheter les manquantes en dollars : panier TCGplayer pré-rempli", async ({ page, account }) => {
  const cards = await legendCards();
  const deck = await prisma.deck.create({
    data: { userId: account.id, name: "Deck achat $", cards: { create: cards.map((card) => ({ cardId: card.id, quantity: 1 })) } },
  });
  const names = await prisma.card.findMany({ where: { id: { in: cards.map((card) => card.id) } }, select: { canonicalName: true } });
  // Monnaie choisie dans ce navigateur (préférence locale), sans toucher au compte.
  await page.addInitScript(() => localStorage.setItem("cptcg-preferences", JSON.stringify({ displayCurrency: "USD" })));
  await page.goto(`/fr/decks?deck=${deck.id}`);
  await settle(page);
  const link = page.getByRole("link", { name: "Acheter les cartes manquantes" });
  const url = new URL((await link.getAttribute("href"))!);
  expect(url.origin + url.pathname).toBe("https://www.tcgplayer.com/massentry");
  expect(url.searchParams.get("productline")).toBe("Cyberpunk TCG");
  const expected = names.map((card) => `1 ${card.canonicalName.replace(/\s+[—–]\s+/g, " - ")}`).sort();
  expect(url.searchParams.get("c")!.split("||").sort()).toEqual(expected);
  await expect(link).toHaveAttribute("target", "_blank");
});

test("la fiche d'une carte du deck montre le tirage de sa vignette (celui possédé)", async ({ page, account }) => {
  const legends = await prisma.card.findMany({
    where: { cardType: "Legend" },
    select: { id: true, name: true, subname: true, printings: { where: { isActive: true, imagePath: { not: null } }, select: { id: true, imagePath: true } } },
    orderBy: { id: "asc" },
  });
  // Legend à plusieurs visuels : on possède le dernier, qui n'est pas celui montré par défaut.
  const legend = legends.find((card) => new Set(card.printings.map((printing) => printing.imagePath)).size > 1);
  if (!legend) throw new Error("aucune Legend à plusieurs visuels");
  const owned = legend.printings.at(-1)!;
  const condition = await prisma.condition.findFirstOrThrow({ where: { code: "NM" } });
  await prisma.collectionItem.create({ data: { userId: account.id, printingId: owned.id, conditionId: condition.id, quantity: 1 } });
  const deck = await prisma.deck.create({ data: { userId: account.id, name: "Deck tirage", cards: { create: [{ cardId: legend.id, quantity: 1 }] } } });
  const label = legend.subname ? `${legend.name}: ${legend.subname}` : legend.name;
  const stem = (src: string | null) => src?.split("/").at(-1)?.replace(/\.[^.]+$/, "");

  await page.goto(`/fr/decks?deck=${deck.id}`);
  await settle(page);
  const thumb = page.getByRole("button", { name: `Voir ${label}` }).first();
  await expect.poll(async () => stem(await thumb.locator("img").getAttribute("src"))).toBe(stem(owned.imagePath));
  await thumb.click();
  await expect.poll(async () => stem(await page.getByRole("dialog").locator("img").first().getAttribute("src"))).toBe(stem(owned.imagePath));
});

test("la liste des decks indique « Complet » ou le nombre de manquantes", async ({ page, account }) => {
  const cards = await legendCards();
  const condition = await prisma.condition.findFirstOrThrow({ where: { code: "NM" } });
  await prisma.collectionItem.create({
    data: { userId: account.id, printingId: cards[0].printings[0].id, conditionId: condition.id, quantity: 1 },
  });
  const complete = await prisma.deck.create({
    data: { userId: account.id, name: "Deck complet", cards: { create: [{ cardId: cards[0].id, quantity: 1 }] } },
  });
  const partial = await prisma.deck.create({
    data: { userId: account.id, name: "Deck partiel", cards: { create: cards.map((card) => ({ cardId: card.id, quantity: 1 })) } },
  });
  await page.goto("/fr/decks");
  await settle(page);
  const summary = (id: string) => page.getByRole("listitem").filter({ has: page.locator(`a[href*="deck=${id}"]`) });
  await expect(summary(complete.id).getByText("Complet", { exact: true })).toBeVisible();
  await expect(summary(partial.id).getByText("2 manquantes", { exact: true })).toBeVisible();
});

test("un deck partagé se lit sans compte, se copie dans ses decks et se révoque", async ({ page, account, browser, baseURL }) => {
  const cards = await legendCards();
  const unit = await unitCard();
  const secretNote = `note-privee-${account.id}`;
  const deck = await prisma.deck.create({
    data: {
      userId: account.id,
      name: "Deck partagé E2E",
      notes: secretNote,
      cards: { create: cards.map((card) => ({ cardId: card.id, quantity: 1 })) },
      sideboard: { create: [{ cardId: unit.id, quantity: 2 }] },
    },
  });
  await page.goto(`/fr/decks?deck=${deck.id}`);
  await settle(page);
  // Hors modification, seules les cartes du deck s'affichent, sans recherche.
  await expect(page.getByPlaceholder("Nom, texte, mot-clé…")).toHaveCount(0);
  await page.getByRole("button", { name: "Modifier", exact: true }).click();
  // Mode Play depuis l'éditeur (cf. specs/decks/play) : en quittant, l'éditeur garde sa recherche.
  // Téléphone : la recherche est sous l'onglet « Ajouter des cartes », qui doit lui aussi rester ouvert.
  const addTab = page.getByRole("tab", { name: "Ajouter des cartes" });
  if (await addTab.isVisible()) await addTab.click();
  const search = page.getByPlaceholder("Nom, texte, mot-clé…");
  await search.fill("Takemura");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator("section[aria-labelledby='play-Legend'] li")).toHaveCount(3);
  await expect(search).toBeHidden();
  // « Retour » ferme la carte ouverte comme sa croix, sans quitter le mode Play ; changer de carte
  // n'ajoute pas d'entrée, et la croix retire celle de l'ouverture.
  const playCard = page.locator("section[aria-labelledby='play-Legend'] li button[data-card-id]").first();
  const cardDialog = page.getByRole("dialog");
  await playCard.click();
  await page.getByRole("button", { name: "Carte suivante" }).click();
  await expect(cardDialog).toBeVisible();
  await page.goBack();
  await expect(cardDialog).toHaveCount(0);
  await expect(page.locator("section[aria-labelledby='play-Legend'] li")).toHaveCount(3);
  await playCard.click();
  await cardDialog.getByRole("button", { name: "Fermer" }).click();
  await expect.poll(() => page.evaluate(() => (window.history.state as { __modal?: number } | null)?.__modal)).toBeUndefined();
  await page.getByRole("button", { name: "Quitter le mode Play" }).click();
  await expect(search).toHaveValue("Takemura");
  await page.getByRole("button", { name: "Partager" }).click();
  await page.getByRole("button", { name: "Créer le lien" }).click();
  const address = page.getByLabel("Adresse du lien");
  await expect(address).toHaveValue(/\/fr\/deck\/[A-Za-z0-9_-]{32}$/);
  const sharedPath = new URL(await address.inputValue()).pathname;
  expect(sharedPath).not.toContain(deck.id);

  // Visiteur sans compte : la liste, la validité et le propriétaire, sans écran de connexion ni donnée privée.
  const visitor = await browser.newContext({
    baseURL,
    serviceWorkers: "block",
    extraHTTPHeaders: { "x-forwarded-for": runClientIp(requireRunId()) },
  });
  try {
    const guest = await visitor.newPage();
    const response = await guest.goto(sharedPath);
    expect(response?.status()).toBe(200);
    await expect(guest.getByRole("heading", { name: "Deck partagé E2E" })).toBeVisible();
    await expect(guest.getByText(`Deck de ${account.displayName}`)).toBeVisible();
    // Les 3 Legends et le sideboard ne comptent pas dans le total des cartes.
    await expect(guest.getByText("0 carte", { exact: true })).toBeVisible();
    await expect(guest.getByRole("heading", { name: "Sideboard · 2" })).toBeVisible();
    await expect(guest.getByRole("link", { name: "Se connecter pour copier ce deck" })).toBeVisible();
    const html = await guest.content();
    for (const secret of [secretNote, account.email, account.id, deck.id]) expect(html).not.toContain(secret);
    await expectNoHorizontalScroll(guest);
    await snap(guest, "deck-partage");
    // Mode Play d'un visiteur : catalogue chargé au clic.
    await guest.getByRole("button", { name: "Play", exact: true }).click();
    await expect(guest.locator("section[aria-labelledby='play-Legend'] li")).toHaveCount(3);
    await guest.getByRole("button", { name: "Quitter le mode Play" }).click();
    await expect(guest.getByRole("heading", { name: "Deck partagé E2E" })).toBeVisible();

    // Compte connecté : « Copier dans mes decks » crée un deck indépendant avec les mêmes cartes.
    await page.goto(sharedPath);
    await page.getByRole("button", { name: "Copier dans mes decks" }).click();
    await expect(page).toHaveURL(/\/fr\/decks\?deck=/);
    const copyId = new URL(page.url()).searchParams.get("deck");
    expect(copyId).toBeTruthy();
    expect(copyId).not.toBe(deck.id);
    const copy = await prisma.deck.findUniqueOrThrow({ where: { id: copyId! }, include: { cards: true, sideboard: true } });
    expect(copy.sideboard.map(({ cardId, quantity }) => ({ cardId, quantity }))).toEqual([{ cardId: unit.id, quantity: 2 }]);
    expect(copy.userId).toBe(account.id);
    expect(copy.name).toBe("Deck partagé E2E");
    expect(copy.notes).toBeNull();
    expect(copy.cards.map((card) => card.cardId).sort()).toEqual(cards.map((card) => card.id).sort());

    // Révocation : l'ancienne adresse répond 404.
    await page.goto(`/fr/decks?deck=${deck.id}`);
    await settle(page);
    await page.getByRole("button", { name: "Partager" }).click();
    await page.getByRole("button", { name: "Révoquer" }).click();
    await expect(page.getByRole("button", { name: "Créer le lien" })).toBeVisible();
    expect((await guest.goto(sharedPath))?.status()).toBe(404);
  } finally {
    await visitor.close();
  }
});

for (const timing of ["en attente", "en cours d'envoi"] as const) {
  test(`un deck supprimé depuis l'éditeur avec une modification ${timing} ne revient pas`, async ({ page, account }) => {
    const failures: string[] = [];
    page.on("response", (response) => {
      if (response.url().includes("/api/decks") && response.status() >= 400) failures.push(`${response.request().method()} ${response.status()}`);
    });
    // Repère le message « deck introuvable », même affiché un seul instant (innerText : texte affiché,
    // pas les traductions embarquées dans les scripts de la page).
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.body?.innerText.includes("Ce deck n’existe plus.")) document.documentElement.dataset.sawNotFound = "1";
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await page.goto("/fr/decks");
    await settle(page);
    await page.getByRole("button", { name: "Nouveau deck" }).click();
    await page.waitForURL(/deck=/);
    await settle(page);
    if (timing === "en cours d'envoi") {
      // Réseau lent : l'enregistrement parti avant la suppression n'atteint le serveur qu'après 1,5 s ;
      // la suppression doit l'attendre au lieu de le croiser.
      await page.route("**/api/decks/*", async (route) => {
        if (route.request().method() !== "PATCH") return route.fallback();
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.fallback();
      });
    }
    await page.getByRole("button", { name: "Ajouter un exemplaire de V: Streetkid" }).click();
    if (timing === "en cours d'envoi") await page.waitForRequest((request) => request.method() === "PATCH");
    await page.getByRole("button", { name: "Supprimer", exact: true }).click();
    await page.getByRole("button", { name: "Confirmer la suppression" }).click();

    await expect(page).not.toHaveURL(/deck=/);
    await expect(page.getByText("Aucun deck pour l’instant")).toBeVisible();
    await page.waitForTimeout(2500);
    await expect(page.getByText("Aucun deck pour l’instant")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dataset.sawNotFound ?? null)).toBeNull();
    expect(await prisma.deck.count({ where: { userId: account.id } })).toBe(0);
    expect(failures).toEqual([]);
  });
}

test("une suppression refusée garde le deck et sa modification en attente", async ({ page, account }) => {
  await page.goto("/fr/decks");
  await settle(page);
  await page.getByRole("button", { name: "Nouveau deck" }).click();
  await page.waitForURL(/deck=/);
  await settle(page);
  await page.route("**/api/decks/*", (route) =>
    route.request().method() === "DELETE" ? route.fulfill({ status: 500, json: { error: "Erreur serveur" } }) : route.fallback(),
  );
  await page.getByRole("button", { name: "Ajouter un exemplaire de V: Streetkid" }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.getByRole("button", { name: "Confirmer la suppression" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Erreur serveur" })).toBeVisible();
  await expect(page).toHaveURL(/deck=/);
  await expect
    .poll(() => prisma.deckCard.count({ where: { deck: { userId: account.id } } }), { timeout: 10_000 })
    .toBe(1);
});

test("un deck supprimé depuis la liste disparaît, les autres restent", async ({ page, account }) => {
  await prisma.deck.createMany({
    data: [
      { userId: account.id, name: "Deck à garder" },
      { userId: account.id, name: "Deck à supprimer" },
    ],
  });
  await page.goto("/fr/decks");
  const doomed = page.getByRole("listitem").filter({ hasText: "Deck à supprimer" });
  await doomed.getByRole("button", { name: "Supprimer" }).click();
  await page.getByRole("button", { name: "Confirmer la suppression" }).click();
  await expect(doomed).toHaveCount(0);
  await expect(page).not.toHaveURL(/deck=/);
  await expect(page.getByRole("listitem").filter({ hasText: "Deck à garder" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("listitem").filter({ hasText: "Deck à garder" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Deck à supprimer" })).toHaveCount(0);
});
