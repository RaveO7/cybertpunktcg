import { mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { cardPhoto } from "../helpers/card-photo";
import { expect, expectNoHorizontalScroll, settle, snap, test } from "./fixtures";

// Alt Cunningham et Rogue Amendiares (Retail, anglais) : tirages dont le prix est dans le catalogue de test.
const ALT = "7b20d318-5d0c-41fd-8a50-2b53b944e9bc.webp";
const ROGUE = "9f251692-ea15-45d9-8fa3-5833453502c6.webp";

test("téléchargement de l'extension sur la page Évaluation (étapes d'installation)", async ({ page, account }) => {
  void account;
  await page.goto("/fr/parametres/evaluation");

  // Bloc replié par défaut, déplié quand un site refuse la lecture du lien.
  await page.getByText("Un site bloque la lecture du lien").click();
  const download = page.getByRole("link", { name: /Télécharger l.extension/ });
  await expect(download).toBeVisible();
  await expect(download).toHaveAttribute("href", /extension-cyberpunk-tcg\.zip$/);
  await expect(page.getByText("Décompresse le fichier téléchargé.")).toBeVisible();

  await settle(page);
  await expectNoHorizontalScroll(page);
  await snap(page, "evaluation-extension");
});

test("évaluation d'un lot depuis le menu Ajouter : photo, prix total, prix par carte et courbe", async ({ page, account }) => {
  void account;
  await page.goto("/fr/decks");
  await page.getByRole("banner").getByRole("button", { name: "Ajouter" }).click();
  await page.getByRole("link", { name: /^Reconnaître sur photo/ }).click();
  await expect(page.getByRole("heading", { name: "Évaluation", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();

  const photo = await cardPhoto(1100, 520, [
    { file: ALT, left: 40, top: 40, width: 290 },
    { file: ROGUE, left: 400, top: 40, width: 290 },
    { file: ALT, left: 760, top: 40, width: 290 },
  ]);
  await page.locator('input[type="file"]').setInputFiles([
    { name: "lot.jpg", mimeType: "image/jpeg", buffer: photo },
    { name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("pas une image") },
  ]);
  await expect(page.getByText("3 cartes dans le lot")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("« notes.jpg » : photo illisible.")).toBeVisible();

  const rows = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /^Comparer/ }) });
  await expect(rows).toHaveCount(3);
  // Pas de correction dans la liste : elle se fait sur la photo en grand.
  await expect(rows.getByRole("combobox")).toHaveCount(0);
  const amount = async (text: string | null) => Number(text?.match(/\d+(?:[.,]\d+)?/)?.[0].replace(",", "."));
  const total = page.locator("section", { has: page.getByRole("heading", { name: "Prix total du lot" }) }).locator("p").first();
  const before = await amount(await total.textContent());
  expect(before).toBeGreaterThan(0);
  await settle(page);
  await expectNoHorizontalScroll(page);
  await snap(page, "evaluation");

  await rows.first().getByRole("button", { name: /^Voir .* courbe/ }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  await rows.first().getByRole("button", { name: /^Retirer/ }).click();
  await expect(page.getByText("2 cartes dans le lot")).toBeVisible();
  const after = await amount(await total.textContent());
  expect(after).toBeLessThan(before);

  // Photos ajoutées après coup : analysées à la suite, sans retélécharger les empreintes ni perdre la première.
  const downloads: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("card-fingerprints")) downloads.push(request.url());
  });
  await page.getByRole("button", { name: "Ajouter des photos" }).click({ trial: true });
  await page.locator('input[type="file"]').setInputFiles({ name: "suite.jpg", mimeType: "image/jpeg", buffer: photo });
  // Mêmes cartes à la même place : les mêmes exemplaires, à moins que l'utilisateur dise le contraire.
  await expect(page.getByText("3 cartes dans le lot")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Compter chaque photo séparément" }).click();
  await expect(page.getByText("5 cartes dans le lot")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Voir la photo \d en grand$/ })).toHaveCount(2);
  expect(await amount(await total.textContent())).toBeGreaterThan(after);
  expect(downloads).toEqual([]);
});

test("même dessin, éditions différentes : tampon et numéro lus sur la photo", async ({ page, account }) => {
  void account;
  await page.goto("/fr/parametres/evaluation");
  await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();
  const photo = await cardPhoto(1500, 560, [
    { file: "7ffa8ba4-f187-4ba0-a719-fa8ebf45a03b.webp", left: 30, top: 40, width: 330 },
    { file: "84278f23-7323-47d2-b639-23edd76f87ae.webp", left: 400, top: 40, width: 330 },
    { file: "2ec85468-7593-4af5-b0d9-aecc1bc82366.webp", left: 770, top: 40, width: 330, angle: 180 },
    { file: "317331e6-55bd-4c4d-9f50-700601f53db2.webp", left: 1140, top: 40, width: 330 },
  ]);
  await page.locator('input[type="file"]').setInputFiles({ name: "editions.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText("4 cartes dans le lot")).toBeVisible({ timeout: 60_000 });
  for (const label of ["#025 · Welcome to Night City — Retail", "#β025 · Welcome to Night City — Beta", "#011 · Pre-Release Beta", "#033 · Night City Brawl S 1"]) {
    await expect(page.getByText(`EN · ${label}`)).toBeVisible();
  }
  await expect(page.getByText("Version à vérifier")).toHaveCount(0);
  await settle(page);
  await expectNoHorizontalScroll(page);
  await snap(page, "evaluation-editions");
});

test("lien d'annonce : photos récupérées puis analysées ; site qui refuse et photo manquante signalés", async ({ page, account }) => {
  void account;
  const photo = await cardPhoto(400, 520, [{ file: ALT, left: 50, top: 40, width: 290 }]);
  let refused = true;
  await page.route("**/api/listing-photos", (route) =>
    refused
      ? route.fulfill({ status: 422, json: { error: "Ce site refuse la lecture automatique de ses annonces." } })
      : route.fulfill({ json: { title: "Lot Arasaka", photos: ["https://img.example.com/1", "https://img.example.com/2"] } }),
  );
  await page.route("**/api/listing-photos/photo", (route) =>
    route.request().postDataJSON().url.endsWith("/1")
      ? route.fulfill({ json: { type: "image/jpeg", data: photo.toString("base64") } })
      : route.fulfill({ status: 422, json: { error: "Photo de l’annonce inaccessible." } }),
  );
  await page.goto("/fr/parametres/evaluation");
  const submit = page.getByRole("button", { name: "Récupérer" });
  await expect(submit).toBeEnabled();
  const link = page.getByRole("textbox", { name: "Lien d’une annonce" });
  await link.fill("https://www.leboncoin.fr/ad/jeux_jouets/1");
  await submit.click();
  await expect(page.getByText("Ce site refuse la lecture automatique de ses annonces.")).toBeVisible();
  await expect(link).toHaveValue("https://www.leboncoin.fr/ad/jeux_jouets/1");
  await settle(page);
  await expectNoHorizontalScroll(page);
  await snap(page, "evaluation-lien-refuse");

  refused = false;
  await submit.click();
  await expect(page.getByText("1 carte dans le lot")).toBeVisible({ timeout: 60_000 });
  await expect(link).toHaveValue("");
  await expect(page.getByText("Ce site refuse")).toHaveCount(0);
  await expect(page.getByText("1 photo non analysée, non comptée")).toBeVisible();
  await expect(page.getByText("Provisoire")).toBeVisible();
  await settle(page);
  await expectNoHorizontalScroll(page);
  await snap(page, "evaluation-lien");

  // Autre annonce avec la même carte : un exemplaire de plus.
  await link.fill("https://www.leboncoin.fr/ad/jeux_jouets/1");
  await submit.click();
  await expect(page.getByText("2 cartes dans le lot")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("1 carte vue sur plusieurs photos n’est comptée qu’une fois.")).toHaveCount(0);

  await page.getByRole("button", { name: "Tout effacer" }).click();
  await expect(page.getByText(/dans le lot/)).toHaveCount(0);
});

test("lien partagé depuis une autre application : rempli et analysé tout seul, une seule fois", async ({ page, account }) => {
  void account;
  const photo = await cardPhoto(400, 520, [{ file: ALT, left: 50, top: 40, width: 290 }]);
  const links: string[] = [];
  let refused = true;
  await page.route("**/api/listing-photos", (route) => {
    links.push(route.request().postDataJSON().link);
    return refused
      ? route.fulfill({ status: 422, json: { error: "Ce site refuse la lecture automatique de ses annonces." } })
      : route.fulfill({ json: { title: "Lot Arasaka", photos: ["https://img.example.com/1"] } });
  });
  await page.route("**/api/listing-photos/photo", (route) => route.fulfill({ json: { type: "image/jpeg", data: photo.toString("base64") } }));

  const link = "https://www.leboncoin.fr/ad/jeux_jouets/1";
  const text = `J'ai trouvé une annonce qui devrait t'intéresser : ${link}`;
  // Adresse ouverte par le service worker (public/sw.js) après un partage.
  const shared = `/fr/parametres/evaluation?${new URLSearchParams({ text })}`;

  // Site qui refuse : le lien reste dans le champ, sans la phrase qui l'entourait.
  await page.goto(shared);
  await expect(page.getByText("Ce site refuse la lecture automatique de ses annonces.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Lien d’une annonce" })).toHaveValue(link);
  // Même texte collé à la main.
  await page.getByRole("textbox", { name: "Lien d’une annonce" }).fill(text);
  await expect(page.getByRole("textbox", { name: "Lien d’une annonce" })).toHaveValue(link);

  refused = false;
  await page.goto(shared);
  await expect(page.getByText("1 carte dans le lot")).toBeVisible({ timeout: 60_000 });
  expect(links).toEqual([link, link]);

  await expect(page).toHaveURL(/\/fr\/parametres\/evaluation$/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Récupérer" })).toBeEnabled();
  await settle(page);
  expect(links).toHaveLength(2);
});

test("annonce envoyée par l'extension de navigateur : photos analysées, photo manquante signalée", async ({ page, account }) => {
  void account;
  const photo = await cardPhoto(400, 520, [{ file: ALT, left: 50, top: 40, width: 290 }]);
  // Tient la place du script de l'extension (extension/src/content.ts) : répond une fois, quand la page est prête.
  await page.addInitScript((data) => {
    let sent = false;
    window.addEventListener("message", (event) => {
      if (event.data?.type !== "cptcg:evaluation-ready" || sent) return;
      sent = true;
      window.postMessage({ type: "cptcg:listing-loading" }, location.origin);
      const photos = [{ type: "image/jpeg", data }, null];
      setTimeout(() => window.postMessage({ type: "cptcg:listing-photos", title: "Lot Arasaka", photos }, location.origin), 1500);
    });
  }, photo.toString("base64"));
  await page.goto("/fr/parametres/evaluation");
  await expect(page.getByText("Récupération des photos de l’annonce…")).toBeVisible();
  await expect(page.getByText("1 carte dans le lot")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("1 photo non analysée, non comptée")).toBeVisible();
});

test("lien refusé au serveur : lu par l'extension de navigateur, sinon refus affiché", async ({ page, account }) => {
  void account;
  const photo = await cardPhoto(400, 520, [{ file: ALT, left: 50, top: 40, width: 290 }]);
  await page.route("**/api/listing-photos", (route) => route.fulfill({ status: 422, json: { error: "Ce site refuse la lecture automatique de ses annonces." } }));
  // Tient la place du script de l'extension : première annonce illisible, deuxième lue.
  await page.addInitScript((data) => {
    let asked = 0;
    window.addEventListener("message", (event) => {
      if (event.data?.type !== "cptcg:listing-link") return;
      asked += 1;
      const answer =
        asked === 1 ? { type: "cptcg:listing-failed" } : { type: "cptcg:listing-photos", title: "Lot Arasaka", photos: [{ type: "image/jpeg", data }] };
      window.postMessage({ type: "cptcg:listing-reading" }, location.origin);
      // Plus long que l'attente d'une extension absente.
      setTimeout(() => window.postMessage(answer, location.origin), 1500);
    });
  }, photo.toString("base64"));
  await page.goto("/fr/parametres/evaluation");
  const submit = page.getByRole("button", { name: "Récupérer" });
  await expect(submit).toBeEnabled();
  const link = page.getByRole("textbox", { name: "Lien d’une annonce" });
  await link.fill("https://www.leboncoin.fr/ad/jeux_jouets/1");
  await submit.click();
  await expect(page.getByText("Ce site refuse la lecture automatique de ses annonces.")).toBeVisible();
  await page.getByRole("link", { name: /extension de navigateur/ }).click();
  await expect(page.getByRole("link", { name: /Télécharger l.extension/ })).toBeVisible();

  await submit.click();
  await expect(page.getByText("1 carte dans le lot")).toBeVisible({ timeout: 60_000 });
  await expect(link).toHaveValue("");
  await expect(page.getByText("Ce site refuse")).toHaveCount(0);
});

test("carte coupée par le bord d'une photo : comptée seule, plus comptée si une autre photo la montre mieux", async ({ page, account }) => {
  void account;
  await page.goto("/fr/parametres/evaluation");
  await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();
  // Alt Cunningham dépasse par le haut : un peu plus du tiers est visible.
  const cut = await cardPhoto(800, 520, [
    { file: ALT, left: 40, top: -255, width: 290 },
    { file: ROGUE, left: 440, top: 60, width: 290 },
  ]);
  await page.locator('input[type="file"]').setInputFiles({ name: "coupee.jpg", mimeType: "image/jpeg", buffer: cut });
  await expect(page.getByText("2 cartes dans le lot")).toBeVisible({ timeout: 60_000 });
  const whole = await cardPhoto(400, 520, [{ file: ALT, left: 50, top: 40, width: 290 }]);
  await page.locator('input[type="file"]').setInputFiles({ name: "entiere.jpg", mimeType: "image/jpeg", buffer: whole });
  await expect(page.getByRole("button", { name: "Voir la photo 2 en grand" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("2 cartes dans le lot")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Comparer Alt Cunningham/ })).toHaveCount(1);
});

test("photos choisies : lot entier puis gros plan d'une carte, comptée une fois sauf demande contraire", async ({ page, account }) => {
  void account;
  await page.goto("/fr/parametres/evaluation");
  await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();
  const lot = await cardPhoto(760, 520, [
    { file: ALT, left: 40, top: 40, width: 290 },
    { file: ROGUE, left: 400, top: 40, width: 290 },
  ]);
  const closeUp = await cardPhoto(560, 760, [{ file: ROGUE, left: 30, top: 30, width: 490 }]);
  await page.locator('input[type="file"]').setInputFiles([
    { name: "lot.jpg", mimeType: "image/jpeg", buffer: lot },
    { name: "gros-plan.jpg", mimeType: "image/jpeg", buffer: closeUp },
  ]);
  await expect(page.getByRole("button", { name: /^Voir la photo \d en grand$/ })).toHaveCount(2, { timeout: 60_000 });
  await expect(page.getByText("2 cartes dans le lot")).toBeVisible();
  await page.getByRole("button", { name: "Compter chaque photo séparément" }).click();
  await expect(page.getByText("3 cartes dans le lot")).toBeVisible();
});

test("annonce avec le lot entier puis le détail :chaque carte comptée une fois, corrigée et retirée partout", async ({ page, account }) => {
  void account;
  const photos = [
    await cardPhoto(800, 520, [{ file: ALT, left: 40, top: 40, width: 290 }, { file: ROGUE, left: 440, top: 40, width: 290 }]),
    await cardPhoto(400, 520, [{ file: ROGUE, left: 50, top: 40, width: 290 }]),
  ];
  await page.route("**/api/listing-photos", (route) => route.fulfill({ json: { title: "Lot", photos: ["https://img.example.com/0", "https://img.example.com/1"] } }));
  await page.route("**/api/listing-photos/photo", (route) =>
    route.fulfill({ json: { type: "image/jpeg", data: photos[Number(route.request().postDataJSON().url.at(-1))].toString("base64") } }),
  );
  await page.goto("/fr/parametres/evaluation");
  await page.getByRole("textbox", { name: "Lien d’une annonce" }).fill("https://www.vinted.fr/items/1");
  await page.getByRole("button", { name: "Récupérer" }).click();
  await expect(page.getByText("Prix final")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("2 cartes dans le lot")).toBeVisible();
  await expect(page.getByText("1 carte vue sur plusieurs photos n’est comptée qu’une fois.")).toBeVisible();
  await settle(page);
  await expectNoHorizontalScroll(page);
  await snap(page, "evaluation-annonce");

  await page.getByRole("button", { name: "Compter chaque photo séparément" }).click();
  await expect(page.getByText("3 cartes dans le lot")).toBeVisible();
  await page.getByRole("button", { name: "Ne pas recompter 1 carte déjà vue sur une autre photo" }).click();
  await expect(page.getByText("2 cartes dans le lot")).toBeVisible();

  // Corrigée sur la photo de détail : la même carte de la photo d'ensemble suit.
  await page.getByRole("button", { name: "Voir la photo 2 en grand" }).click();
  const dialog = page.getByRole("dialog", { name: "Photo 2" });
  await dialog.getByRole("button", { name: /^Comparer Rogue Amendiares/ }).click();
  await dialog.getByRole("button", { name: "Changer de carte" }).click();
  await dialog.getByRole("searchbox", { name: "Quelle est cette carte ?" }).fill("Placide");
  await dialog.getByRole("button", { name: /^Choisir Placide/ }).first().click();
  await dialog.getByRole("button", { name: "Fermer" }).click();
  await expect(page.getByText("2 cartes dans le lot")).toBeVisible();
  const rows = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /^Comparer/ }) });
  await expect(rows.filter({ hasText: "Rogue" })).toHaveCount(0);
  await rows.filter({ hasText: "Placide" }).getByRole("button", { name: /^Retirer/ }).click();
  await expect(page.getByText("1 carte dans le lot")).toBeVisible();
});

test("annonce : même carte photographiée à part au milieu d'autres cartes, comptée comme un deuxième exemplaire", async ({ page, account }) => {
  void account;
  const row = (files: string[]) => cardPhoto(1160, 480, files.map((file, i) => ({ file, left: 30 + i * 380, top: 40, width: 280 })));
  const photos = [await row([ALT, ROGUE, "089df0e6-0000-4e6c-b6d3-d9119466b624.webp"]), await row(["317331e6-55bd-4c4d-9f50-700601f53db2.webp", ALT, "4b5dc479-0db1-46dd-859f-e7dc34d50f03.webp"])];
  await page.route("**/api/listing-photos", (route) => route.fulfill({ json: { title: "Lot", photos: ["https://img.example.com/0", "https://img.example.com/1"] } }));
  await page.route("**/api/listing-photos/photo", (route) =>
    route.fulfill({ json: { type: "image/jpeg", data: photos[Number(route.request().postDataJSON().url.at(-1))].toString("base64") } }),
  );
  await page.goto("/fr/parametres/evaluation");
  await page.getByRole("textbox", { name: "Lien d’une annonce" }).fill("https://www.vinted.fr/items/1");
  await page.getByRole("button", { name: "Récupérer" }).click();
  await expect(page.getByText("6 cartes dans le lot")).toBeVisible({ timeout: 60_000 });
  // L'utilisateur garde le dernier mot.
  await page.getByRole("button", { name: "Ne pas recompter 1 carte déjà vue sur une autre photo" }).click();
  await expect(page.getByText("5 cartes dans le lot")).toBeVisible();
});

test("extension entière sauf quelques numéros, en plus des photos : prix du lot et cartes absentes de la collection", async ({ page, account }) => {
  await page.goto("/fr/parametres/evaluation");
  await page.getByRole("button", { name: "Extension entière" }).click();
  await page.getByRole("combobox", { name: "Extension" }).selectOption({ label: "Welcome to Night City — Retail" });
  await expect(page.getByRole("button", { name: /^Ajouter 172 cartes au lot/ })).toBeVisible();
  await page.getByRole("textbox", { name: "Numéros" }).fill("je les ai toutes sauf la 171 170 145 140 139 128 et 900");
  await expect(page.getByText("6 cartes manquent au lot")).toBeVisible();
  await expect(page.getByText("Introuvables dans cette extension : 900")).toBeVisible();
  await settle(page);
  await expectNoHorizontalScroll(page);
  await snap(page, "evaluation-extension");
  await page.getByRole("button", { name: /^Ajouter 166 cartes au lot/ }).click();
  await expect(page.getByText("166 cartes dans le lot")).toBeVisible();
  await expect(page.getByText("166 cartes que vous n’avez pas")).toBeVisible();

  // Tri et recherche dans la liste ; le total reste celui du lot entier.
  const listed = page.getByRole("button", { name: /^Voir .* courbe/ });
  await page.getByRole("combobox", { name: "Tri" }).selectOption({ label: "Numéro" });
  await expect(listed.first()).toContainText("#001");
  await page.getByRole("button", { name: /^Inverser l’ordre/ }).click();
  await expect(listed.first()).toContainText("#169");
  await settle(page);
  await expectNoHorizontalScroll(page);
  await snap(page, "evaluation-tri");
  await page.getByRole("searchbox", { name: "Chercher dans le lot" }).fill("161");
  await expect(listed).toHaveCount(1);
  await expect(listed).toContainText("#161");
  await expect(page.getByText("166 cartes dans le lot")).toBeVisible();
  await page.getByRole("searchbox", { name: "Chercher dans le lot" }).fill("");

  // Photo d'une carte de l'extension : comptée une seule fois ; retirée, elle ne revient pas par l'extension.
  const photo = await cardPhoto(400, 520, [{ file: ALT, left: 50, top: 40, width: 290 }]);
  await page.locator('input[type="file"]').setInputFiles({ name: "lot.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByRole("button", { name: /^Comparer Alt Cunningham/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Prix final")).toBeVisible();
  await expect(page.getByText("166 cartes dans le lot")).toBeVisible();
  await snap(page, "evaluation-lot-complet");
  await page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /^Comparer/ }) }).getByRole("button", { name: /^Retirer/ }).click();
  await expect(page.getByText("165 cartes dans le lot")).toBeVisible();

  // Numéro oublié : le formulaire est resté rempli.
  await page.getByRole("button", { name: "Extension entière" }).click();
  await page.getByRole("textbox", { name: "Numéros" }).fill("171 170 145 140 139 128 127");
  await page.getByRole("button", { name: /^Ajouter 165 cartes au lot/ }).click();
  await expect(page.getByText("165 cartes dans le lot")).toBeVisible();

  // Carte ajoutée une à une : un exemplaire de plus.
  await page.getByRole("button", { name: "Une carte" }).click();
  await page.getByRole("searchbox", { name: "Quelle est cette carte ?" }).fill("Alt Cunningham");
  await page.getByRole("button", { name: /^Choisir Alt Cunningham/ }).first().click();
  await expect(page.getByText("166 cartes dans le lot")).toBeVisible();

  // Tout le lot, cartes sans photo comprises.
  await page.getByRole("button", { name: "Ajouter les 166 cartes à ma collection" }).click();
  await expect(page.getByText("166 cartes ajoutées à votre collection.")).toBeVisible();
  const saved = await prisma.collectionItem.aggregate({ where: { userId: account.id }, _sum: { quantity: true } });
  expect(saved._sum.quantity).toBe(166);
  await expect(page.getByRole("button", { name: /à ma collection$/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Tout effacer" }).click();
  await expect(page.getByText(/dans le lot/)).toHaveCount(0);
});

test("analyse en échec une première fois : réessayée toute seule", async ({ page, account }) => {
  void account;
  let requests = 0;
  await page.route("**/card-fingerprints.bin", (route) => {
    requests++;
    return requests === 1 ? route.fulfill({ status: 503 }) : route.continue();
  });
  await page.goto("/fr/parametres/evaluation");
  await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();
  const photo = await cardPhoto(400, 520, [{ file: ALT, left: 50, top: 40, width: 290 }]);
  await page.locator('input[type="file"]').setInputFiles({ name: "lot.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText("1 carte dans le lot")).toBeVisible({ timeout: 60_000 });
  expect(requests).toBe(2);
});

test("photo en grand : comparer une carte, la corriger, puis donner celle qui a été ratée", async ({ page, account }) => {
  void account;
  await page.goto("/fr/parametres/evaluation");
  await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();
  // Moitié droite vide : la place d'une carte ratée.
  const photo = await cardPhoto(800, 520, [{ file: ALT, left: 40, top: 40, width: 290 }]);
  await page.locator('input[type="file"]').setInputFiles({ name: "lot.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText("1 carte dans le lot")).toBeVisible({ timeout: 60_000 });

  await page.getByRole("button", { name: "Voir la photo 1 en grand" }).click();
  const dialog = page.getByRole("dialog", { name: "Photo 1" });
  const picture = dialog.getByRole("img", { name: "Photo analysée, cartes reconnues numérotées" });
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

  await dialog.getByRole("button", { name: /^Comparer Alt Cunningham/ }).click();
  await expect(dialog.getByRole("img", { name: "Sur la photo" })).toBeVisible();
  await expect(dialog.getByRole("img", { name: "Carte trouvée" })).toBeVisible();
  await settle(page);
  await snap(page, "evaluation-comparer");

  await dialog.getByRole("button", { name: "Changer de carte" }).click();
  await dialog.getByRole("searchbox", { name: "Quelle est cette carte ?" }).fill("Rogue Amendiares");
  await dialog.getByRole("button", { name: /^Choisir Rogue Amendiares/ }).first().click();
  await expect(dialog.getByRole("button", { name: /^Comparer Rogue Amendiares/ })).toHaveCount(1);

  const spot = dialog.getByRole("button", { name: "Ajouter la carte à cet endroit de la photo" });
  const box = await spot.boundingBox();
  if (!box) throw new Error("Photo sans dimensions.");
  await spot.click({ position: { x: box.width * 0.75, y: box.height / 2 } });
  await dialog.getByRole("searchbox", { name: "Quelle est cette carte ?" }).fill("Alt Cunningham");
  await dialog.getByRole("button", { name: /^Choisir Alt Cunningham/ }).first().click();
  await expect(dialog.getByRole("button", { name: /^Comparer Alt Cunningham/ })).toBeVisible();

  // Carte ratée (ici retirée) touchée sur la photo : proposée d'elle-même, sans connaître son nom.
  await dialog.getByRole("button", { name: /^Comparer Rogue Amendiares/ }).click();
  await dialog.getByRole("button", { name: /^Retirer/ }).click();
  const full = await spot.boundingBox();
  if (!full) throw new Error("Photo sans dimensions.");
  await spot.click({ position: { x: (full.width * 185) / 800, y: (full.height * 243) / 520 } });
  await expect(dialog.getByText("La plus probable")).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("img", { name: "Sur la photo" })).toBeVisible();
  await settle(page);
  await snap(page, "evaluation-proposer");
  await dialog.getByRole("button", { name: /^Choisir Alt Cunningham/ }).first().click();
  await expect(dialog.getByRole("button", { name: /^Comparer Alt Cunningham/ })).toHaveCount(2);

  await dialog.getByRole("button", { name: "Fermer" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("2 cartes dans le lot")).toBeVisible();
});

test("carte non reconnue au milieu des autres : signalée, puis identifiée ; un double compte deux fois", async ({ page, account }) => {
  await page.goto("/fr/parametres/evaluation");
  await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();
  // Carte en miroir : autant de détails que les autres, mais impossible à reconnaître.
  const photo = await cardPhoto(1300, 480, [
    { file: ALT, left: 40, top: 30, width: 290 },
    { file: ROGUE, left: 350, top: 30, width: 290, mirrored: true },
    { file: ROGUE, left: 660, top: 30, width: 290 },
    { file: ALT, left: 970, top: 30, width: 290 },
  ]);
  await page.locator('input[type="file"]').setInputFiles({ name: "lot.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText("3 cartes dans le lot")).toBeVisible({ timeout: 60_000 });

  await expect(page.getByText("1 carte non reconnue, non comptée")).toBeVisible();
  await expect(page.getByText("Provisoire")).toBeVisible();
  await expect(page.getByText("Prix final")).toHaveCount(0);
  // Dernière ligne de la liste : vide, à identifier.
  await page
    .getByRole("list")
    .filter({ hasText: "Carte non reconnue" })
    .getByRole("listitem")
    .last()
    .getByRole("button", { name: "Identifier la carte non reconnue 1" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Photo 1" });
  await expect(dialog.getByRole("img", { name: "Sur la photo" })).toBeVisible({ timeout: 30_000 });
  await settle(page);
  await snap(page, "evaluation-non-reconnue");
  await dialog.getByRole("searchbox", { name: "Quelle est cette carte ?" }).fill("Alt Cunningham");
  await dialog.getByRole("button", { name: /^Choisir Alt Cunningham/ }).first().click();
  await expect(dialog.getByRole("button", { name: /^Comparer Alt Cunningham/ })).toHaveCount(3);

  await dialog.getByRole("button", { name: "Fermer" }).click();
  await expect(page.getByText("4 cartes dans le lot")).toBeVisible();
  await expect(page.getByText("Prix final")).toBeVisible();
  await expect(page.getByText(/non reconnue/)).toHaveCount(0);

  // Tout le lot en un geste ; le bouton disparaît pour ne pas l'ajouter deux fois.
  await page.getByRole("button", { name: "Ajouter les 4 cartes à ma collection" }).click();
  await expect(page.getByText("4 cartes ajoutées à votre collection.")).toBeVisible();
  await expect(page.getByRole("button", { name: /à ma collection$/ })).toHaveCount(0);
  const saved = await prisma.collectionItem.aggregate({ where: { userId: account.id }, _sum: { quantity: true } });
  expect(saved._sum.quantity).toBe(4);
});

test("cadre d'une carte non reconnue redimensionné, et carte cachée par une autre ajoutée : morceaux de photo envoyés", async ({ page, account, browserName, isMobile }) => {
  void account;
  const crops: { foundPrintingId: string | null; crop: string }[] = [];
  await page.route("**/api/card-corrections", (route) => {
    crops.push(route.request().postDataJSON());
    return route.fulfill({ status: 204 });
  });
  const cropSize = async (index: number) => {
    await expect.poll(() => crops.length, { timeout: 30_000 }).toBeGreaterThan(index);
    const { width, height } = await sharp(Buffer.from(crops[index].crop, "base64")).metadata();
    return width / height;
  };
  await page.goto("/fr/parametres/evaluation");
  await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();
  // Rogue en miroir : vue mais pas reconnue. Dernière carte : une Alt presque entièrement sous une autre Alt, une
  // fine bande dépassant à gauche — trop peu décalée pour être comptée à part (sous MIN_SHIFT), donc à ajouter à la main.
  const photo = await cardPhoto(1300, 480, [
    { file: ALT, left: 30, top: 30, width: 280 },
    { file: ROGUE, left: 330, top: 30, width: 280, mirrored: true },
    { file: ROGUE, left: 630, top: 30, width: 280 },
    { file: ALT, left: 930, top: 30, width: 280 },
    { file: ALT, left: 905, top: 30, width: 280 },
  ]);
  await page.locator('input[type="file"]').setInputFiles({ name: "lot.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText("3 cartes dans le lot")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Voir la photo 1 en grand" }).click();
  const dialog = page.getByRole("dialog", { name: "Photo 1" });

  const frame = dialog.getByRole("button", { name: "Déplacer le cadre" });
  const place = async () => {
    const box = await frame.boundingBox();
    if (!box) throw new Error("Cadre sans dimensions.");
    return box;
  };
  // Vrai geste du doigt sur téléphone (Chrome seul sait le simuler) : la souris ne voit pas un défilement qui coupe le geste.
  const cdp = isMobile && browserName === "chromium" ? await page.context().newCDPSession(page) : null;
  /** Tire le centre d'une poignée, en plusieurs pas comme un vrai geste. */
  const drag = async (name: string, x: number, y: number) => {
    const box = await dialog.getByRole("button", { name }).boundingBox();
    if (!box) throw new Error(`${name} : sans dimensions.`);
    const [startX, startY] = [box.x + box.width / 2, box.y + box.height / 2];
    if (cdp) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: startX, y: startY }] });
      for (let step = 1; step <= 5; step++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: startX + (x * step) / 5, y: startY + (y * step) / 5 }] });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      return;
    }
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + x, startY + y, { steps: 5 });
    await page.mouse.up();
  };

  // Carte non reconnue : cadre réduit de moitié par la droite, puis nommée.
  await dialog.getByRole("button", { name: "Identifier la carte non reconnue 1" }).click();
  const before = await place();
  await drag("Redimensionner le cadre par le coin 3", -before.width / 2, 0);
  await expect.poll(async () => (await place()).width / before.width).toBeCloseTo(0.5, 1);
  expect((await place()).height).toBeCloseTo(before.height, 0);
  // Au clavier aussi.
  const narrow = await place();
  await dialog.getByRole("button", { name: "Redimensionner le cadre par le coin 3" }).press("ArrowRight");
  await expect.poll(async () => (await place()).width).toBeGreaterThan(narrow.width);
  await dialog.getByRole("searchbox", { name: "Quelle est cette carte ?" }).fill("Placide");
  await dialog.getByRole("button", { name: /^Choisir Placide/ }).first().click();
  // Choisie avant la fin de la recherche ou après : son morceau de photo part dans les deux cas.
  expect(await cropSize(0)).toBeLessThan(0.5);
  await expect(dialog.getByRole("button", { name: /^Identifier la carte non reconnue/ })).toHaveCount(0);

  // Carte cachée : le bouton pose un cadre, resserré sur la bande visible.
  await dialog.getByRole("button", { name: "Ajouter une carte" }).click();
  await expect(frame).toBeVisible();
  const picture = await dialog.getByRole("img", { name: "Photo analysée, cartes reconnues numérotées" }).boundingBox();
  if (!picture) throw new Error("Photo sans dimensions.");
  const unit = picture.width / 1300;
  const start = await place();
  await drag("Déplacer le cadre", picture.x + 930 * unit - start.x, picture.y + 30 * unit - start.y);
  const moved = await place();
  await drag("Redimensionner le cadre par le coin 3", 70 * unit - moved.width, 0);
  await expect.poll(async () => (await place()).width / unit).toBeLessThan(80);
  await expect(dialog.getByRole("img", { name: "Sur la photo" })).toBeVisible({ timeout: 30_000 });
  await settle(page);
  await expectNoHorizontalScroll(page);
  await snap(page, "evaluation-cadre");
  await dialog.getByRole("searchbox", { name: "Quelle est cette carte ?" }).fill("Alt Cunningham");
  await dialog.getByRole("button", { name: /^Choisir Alt Cunningham/ }).last().click();
  expect(await cropSize(1)).toBeLessThan(0.25);
  expect(crops.every(({ foundPrintingId }) => foundPrintingId === null)).toBe(true);

  await dialog.getByRole("button", { name: "Fermer" }).click();
  await expect(page.getByText("5 cartes dans le lot")).toBeVisible();
  await expect(page.getByText("Prix final")).toBeVisible();
});

test("photo touchée par le téléphone après le choix : analysée quand même ; refusée dès le choix : signalée", async ({ page, account }) => {
  void account;
  // Hors du dossier du test : son nom accentué rend le fichier introuvable pour Chrome sur une machine sans locale.
  const folder = await mkdtemp(join(tmpdir(), "evaluation-"));
  const path = join(folder, "lot.jpg");
  try {
    await writeFile(path, await cardPhoto(400, 520, [{ file: ALT, left: 50, top: 40, width: 290 }]));
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/card-fingerprints.bin", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/fr/parametres/evaluation");
    await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();
    const download = page.waitForRequest("**/card-fingerprints.bin");
    await page.locator('input[type="file"]').setInputFiles(path);
    await download;
    // Date de modification changée : le navigateur refuse désormais de lire le fichier d'origine.
    await utimes(path, new Date(), new Date(Date.now() + 60_000));
    release();
    await expect(page.getByText("1 carte dans le lot")).toBeVisible({ timeout: 60_000 });

    // Touchée avant même la première lecture : la lecture directe est refusée, la photo est lue quand même.
    await page.evaluate(() => {
      const read = File.prototype.arrayBuffer;
      Object.assign(window, { read });
      let first = true;
      File.prototype.arrayBuffer = function () {
        if (!first) return read.call(this);
        first = false;
        return Promise.reject(new DOMException("Lecture refusée.", "NotReadableError"));
      };
    });
    await page.locator('input[type="file"]').setInputFiles(path);
    await expect(page.getByText("2 cartes dans le lot")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("NotReadableError")).toHaveCount(0);

    await page.evaluate(() => {
      File.prototype.arrayBuffer = () => Promise.reject(new DOMException("Lecture refusée.", "NotReadableError"));
    });
    await page.locator('input[type="file"]').setInputFiles(path);
    await expect(page.getByText("votre appareil n’a pas laissé lire cette photo")).toBeVisible();
    await expect(page.getByText("NotReadableError")).toBeVisible();
    await expect(page.getByRole("button", { name: "Ajouter des photos" })).toBeEnabled();
    await expect(page.getByText("1 photo non analysée, non comptée")).toBeVisible();

    // Choisie de nouveau, cette fois lisible : son échec disparaît.
    await page.evaluate(() => {
      File.prototype.arrayBuffer = (window as unknown as { read: typeof File.prototype.arrayBuffer }).read;
    });
    await page.locator('input[type="file"]').setInputFiles(path);
    await expect(page.getByText("3 cartes dans le lot")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/non analysée/)).toHaveCount(0);
    await expect(page.getByText("Prix final")).toBeVisible();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("connexion perdue : photos gardées, puis analysées avec « Réessayer »", async ({ page, account }) => {
  void account;
  let online = false;
  await page.route("**/card-fingerprints.bin", (route) => (online ? route.continue() : route.abort("connectionreset")));
  await page.goto("/fr/parametres/evaluation");
  await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();
  const photo = await cardPhoto(400, 520, [{ file: ALT, left: 50, top: 40, width: 290 }]);
  await page.locator('input[type="file"]').setInputFiles({ name: "lot.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText("Connexion trop faible : la photo n’a pas pu être analysée.")).toBeVisible({ timeout: 30_000 });
  await settle(page);
  await snap(page, "evaluation-connexion");

  online = true;
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByText("1 carte dans le lot")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Connexion trop faible")).toHaveCount(0);
});

test("connexion perdue au moment de charger l'analyse : signalée, sans rester bloqué", async ({ page, account }) => {
  void account;
  let online = false;
  await page.context().route("**/turbopack-worker-*.js", (route) => (online ? route.continue() : route.abort("connectionreset")));
  await page.goto("/fr/parametres/evaluation");
  await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();
  const photo = await cardPhoto(400, 520, [{ file: ALT, left: 50, top: 40, width: 290 }]);
  await page.locator('input[type="file"]').setInputFiles({ name: "lot.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByText("Connexion trop faible")).toBeVisible({ timeout: 30_000 });
  online = true;
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByText("1 carte dans le lot")).toBeVisible({ timeout: 60_000 });
});

test("carte corrigée : envoyée sans la photo entière", async ({ page, account }) => {
  void account;
  const sent: { foundPrintingId: string | null; correctPrintingId: string; crop: string }[] = [];
  await page.route("**/api/card-corrections", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  const photo = await cardPhoto(800, 520, [{ file: ALT, left: 40, top: 40, width: 290 }]);
  await page.goto("/fr/parametres/evaluation");
  await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();
  await page.locator('input[type="file"]').setInputFiles({ name: "lot.jpg", mimeType: "image/jpeg", buffer: photo });
  await page.getByRole("button", { name: /^Comparer Alt Cunningham/ }).last().click({ timeout: 60_000 });
  const dialog = page.getByRole("dialog", { name: "Photo 1" });
  await dialog.getByRole("button", { name: "Changer de carte" }).click();
  await dialog.getByRole("searchbox", { name: "Quelle est cette carte ?" }).fill("Rogue Amendiares");
  await dialog.getByRole("button", { name: /^Choisir Rogue Amendiares/ }).first().click();
  await expect(dialog.getByRole("button", { name: /^Comparer Rogue Amendiares/ })).toHaveCount(1);

  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].foundPrintingId).not.toBeNull();
  expect(sent[0].correctPrintingId).not.toBe(sent[0].foundPrintingId);
  // Morceau de la seule carte, à la hauteur des morceaux affichés ; jamais la photo entière.
  const { width = 0, height } = await sharp(Buffer.from(sent[0].crop, "base64")).metadata();
  expect(height).toBe(420);
  expect(width).toBeLessThan(330);
});

test("partage arrivé avant l'installation du service worker : demande de partager de nouveau", async ({ page, account }) => {
  void account;
  const response = await page.request.post("/api/share-target?lang=fr", { multipart: { text: "lot" }, maxRedirects: 0 });
  expect(response.status()).toBe(303);
  await page.goto(response.headers().location);
  await expect(page.getByText("Les photos partagées ne sont pas arrivées.")).toBeVisible();
  await expect(page).toHaveURL(/\/fr\/parametres\/evaluation$/);
});

test.describe("app installée (service worker actif)", () => {
  test.use({ serviceWorkers: "allow" });

  test("captures d'écran ou lien partagés depuis une autre application : reçus par le service worker, analysés une fois", async ({ page, account }) => {
    void account;
    const photo = await cardPhoto(400, 520, [{ file: ALT, left: 50, top: 40, width: 290 }]);
    const other = await cardPhoto(400, 520, [{ file: ROGUE, left: 50, top: 40, width: 290 }]);
    const links: string[] = [];
    await page.route("**/api/listing-photos", (route) => {
      links.push(route.request().postDataJSON().link);
      return route.fulfill({ status: 422, json: { error: "Ce site refuse la lecture automatique de ses annonces." } });
    });
    await page.goto("/fr/parametres/evaluation");
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await settle(page);

    // Même envoi qu'Android : le formulaire décrit par le manifeste.
    const share = (text: string, images: string[]) =>
      page.evaluate(
        async ([text, images]) => {
          const { share_target: target } = await (await fetch("/fr/manifest.webmanifest")).json();
          const form = document.createElement("form");
          Object.assign(form, { action: target.action, method: target.method, enctype: target.enctype });
          const field = (name: string, type: string) => {
            const input = Object.assign(document.createElement("input"), { name, type });
            form.append(input);
            return input;
          };
          field(target.params.text, "text").value = text;
          const files = new DataTransfer();
          for (const [i, data] of images.entries()) {
            files.items.add(new File([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], `capture é ${i}.jpg`, { type: "image/jpeg" }));
          }
          const photos = field(target.params.files[0].name, "file");
          photos.multiple = true;
          photos.files = files.files;
          document.body.append(form);
          form.submit();
        },
        [text, images] as const,
      );

    await share("https://www.leboncoin.fr/ad/jeux/1", [photo.toString("base64"), other.toString("base64")]);
    await expect(page.getByText("2 cartes dans le lot")).toBeVisible({ timeout: 60_000 });
    await expect(page).toHaveURL(/\/fr\/parametres\/evaluation$/);
    // Lien prêt mais pas demandé : les photos partagées suffisent.
    await expect(page.getByRole("textbox", { name: "Lien d’une annonce" })).toHaveValue("https://www.leboncoin.fr/ad/jeux/1");
    expect(links).toEqual([]);
    expect(await page.evaluate(() => caches.has("cptcg-shared-v1"))).toBe(false);

    await share("https://www.leboncoin.fr/ad/jeux/2", []);
    await expect(page.getByText("Ce site refuse la lecture automatique de ses annonces.")).toBeVisible();
    expect(links).toEqual(["https://www.leboncoin.fr/ad/jeux/2"]);
  });

  test("après une mise à jour du site, l'analyse lance la nouvelle version et non celle gardée en cache", async ({ page, account }) => {
    void account;
    await page.addInitScript(() => {
      const workers: string[] = [];
      Object.assign(window, { workers });
      window.Worker = class extends Worker {
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options);
          workers.push(String(url));
        }
      };
    });
    const photo = await cardPhoto(400, 520, [{ file: ALT, left: 50, top: 40, width: 290 }]);
    const evaluate = async () => {
      await page.goto("/fr/parametres/evaluation");
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await expect(page.getByRole("button", { name: "Choisir des photos" })).toBeEnabled();
      await page.locator('input[type="file"]').setInputFiles({ name: "lot.jpg", mimeType: "image/jpeg", buffer: photo });
      await expect(page.getByText("1 carte dans le lot")).toBeVisible({ timeout: 60_000 });
      return page.evaluate(() => (window as unknown as { workers: string[] }).workers);
    };
    const [script] = await evaluate();

    // Même script demandé par une « ancienne version », avec d'autres fichiers après le « # » : c'est cette copie qui reste.
    await page.evaluate(async (url) => {
      const cache = await caches.open("cptcg-static-v1");
      const cached = async () => (await cache.keys()).some((key) => key.url.includes("/turbopack-worker-"));
      for (const key of await cache.keys()) if (key.url.includes("/turbopack-worker-")) await cache.delete(key);
      new Worker(`${url.split("#")[0]}#params=${encodeURIComponent('[["/ancienne-version.js"],"","","",""]')}`);
      while (!(await cached())) await new Promise((resolve) => setTimeout(resolve, 50));
    }, script);

    // Un seul lancement : la bonne version tout de suite, sans passer par le second essai de la page.
    expect(await evaluate()).toHaveLength(1);
  });
});
