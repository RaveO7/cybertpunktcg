import { expect, settle, test } from "./fixtures";

/**
 * Catalogue public, rendu allégé : toutes les tuiles sont dans le HTML serveur (liens et noms, pour les
 * moteurs), mais seules les 20 premières tuiles ont leur image au chargement ; la suite passe en tuile
 * complète (halos, image) à l'approche de l'écran. Visiteur : rien n'est créé en base.
 */

test.use({ signedIn: false });

test("catalogue : toutes les cartes dans le HTML, images affichées par paquets", async ({ page, request }) => {
  const html = await (await request.get("/fr/cartes")).text();
  // Fiches seulement (« /fr/cartes/x ») : les pages carrefour (« /fr/cartes/couleur/red ») ont un segment de plus.
  const serverLinks = new Set(html.match(/href="\/fr\/cartes\/[^"/]+"/g) ?? []);
  test.skip(serverLinks.size <= 40, "Pas assez de cartes dans le catalogue local.");

  await page.goto("/fr/cartes");
  await settle(page);
  const tiles = page.locator("main ul.grid > li");
  const withImage = tiles.filter({ has: page.locator("a img") });
  // Chaque carte garde sa tuile et son lien ; seules les premières ont déjà leur image.
  await expect(tiles).toHaveCount(serverLinks.size);
  await expect(page.locator("main ul.grid a[href^='/fr/cartes/']")).toHaveCount(serverLinks.size);
  await expect(withImage).toHaveCount(20);

  // En descendant, les images arrivent d'elles-mêmes, paquet par paquet, jusqu'à la dernière carte.
  const pending = tiles.filter({ hasNot: page.locator("a img") });
  await expect(async () => {
    if ((await pending.count()) > 0) await pending.first().scrollIntoViewIfNeeded({ timeout: 1_000 });
    await expect(withImage).toHaveCount(serverLinks.size, { timeout: 1_000 });
  }).toPass();
  // Tuile complétée dans le navigateur : halos et image nommée, comme une tuile rendue au serveur.
  const revealed = tiles.last();
  await expect(revealed.locator("img.card-ambilight")).toHaveCount(2);
  await expect(revealed.locator("a img")).toHaveAttribute("alt", /.+/);
  await expect(page.locator("main li[data-thumb]")).toHaveCount(0);

  // Le lien d'une tuile ouvre toujours la fiche.
  const last = tiles.last().getByRole("link");
  const href = await last.getAttribute("href");
  await last.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
});

test("collection : premières images préchargées, jamais depuis le <body>", async ({ request }) => {
  // preload() de la route parallèle @preload. Build de production : en-tête Link (priorité haute) et <head> ;
  // serveur de dev : indications du flux RSC (:HL[…]). L'emplacement n'est plus rendu dans le <head> : il y
  // faisait échouer l'hydratation par intermittence.
  const response = await request.get("/fr/cards");
  const html = await response.text();
  const cardImageLinks = (text: string) =>
    (text.match(/<link[^>]*>/g) ?? []).filter((tag) => tag.includes("/card-images/") && tag.includes('as="image"'));
  const inHeader = (response.headers()["link"] ?? "")
    .split(", <")
    .filter((entry) => entry.includes("/card-images/") && entry.includes('as="image"'));
  const inHead = cardImageLinks(html.slice(0, html.indexOf("</head>")));
  const hints = html.match(/:HL\[\\"\/card-images\/[^\\]+\\",\\"image\\"/g) ?? [];
  expect(inHeader.length + inHead.length + hints.length).toBeGreaterThanOrEqual(2);
  expect(cardImageLinks(html.slice(html.indexOf("<body")))).toHaveLength(0);
});
