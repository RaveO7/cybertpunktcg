import { expect, expectNoHorizontalScroll, test } from "./fixtures";

/**
 * Pages personnage (spec catalog/character-pages) : une page par personnage avec toutes ses cartes,
 * données structurées, liens depuis les fiches et la liste des cartes. Aucune donnée créée (pas de compte).
 */
test.use({ signedIn: false });

test("page d'un personnage : titre, cartes liées à leur fiche, JSON-LD, autres personnages", async ({ page }) => {
  const response = await page.goto("/en/cards/character/goro-takemura");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/^Goro Takemura — all Cyberpunk TCG cards/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Goro Takemura — all Cyberpunk TCG cards");
  for (const slug of ["goro-takemura-hands-unclean", "goro-takemura-vengeful-bodyguard", "goro-takemura-losing-his-way"]) {
    await expect(page.locator(`main a[href="/en/cards/${slug}"]`).first()).toBeVisible();
  }
  const jsonLd = (await page.locator('script[type="application/ld+json"]').allTextContents()).join("\n");
  expect(jsonLd).toContain('"BreadcrumbList"');
  expect(jsonLd).toContain('"ItemList"');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/en\/cards\/character\/goro-takemura$/);
  // Autres personnages : la page courante marquée, les autres liées.
  const others = page.getByRole("navigation", { name: "By character" });
  await expect(others.locator('[aria-current="page"]', { hasText: "Goro Takemura" })).toBeVisible();
  await expect(others.locator('a[href="/en/cards/character/hanako-arasaka"]')).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("personnage d'une seule carte et personnage inconnu", async ({ page }) => {
  await page.goto("/fr/cartes/personnage/rebecca");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rebecca — toutes ses cartes Cyberpunk TCG");
  await expect(page.locator('main a[href="/fr/cartes/rebecca-having-a-moment"]').first()).toBeVisible();
  const missing = await page.goto("/fr/cartes/personnage/satori");
  expect(missing?.status()).toBe(404);
});

test("fiche : un lien vers la page de chaque personnage, même sans autre carte", async ({ page }) => {
  await page.goto("/fr/cartes/cm-jackie-v-chooms-to-the-end-924040");
  await expect(page.getByRole("link", { name: "Toutes les cartes de Jackie Welles →" })).toHaveAttribute("href", "/fr/cartes/personnage/jackie-welles");
  await expect(page.getByRole("link", { name: "Toutes les cartes de V →" })).toHaveAttribute("href", "/fr/cartes/personnage/v");
  await page.goto("/fr/cartes/rebecca-having-a-moment");
  await expect(page.getByRole("link", { name: "Toutes les cartes de Rebecca →" })).toHaveAttribute("href", "/fr/cartes/personnage/rebecca");
});

test("liste des cartes : groupe « Par personnage »", async ({ page }) => {
  await page.goto("/fr/cartes");
  const group = page.getByRole("navigation", { name: "Par personnage" });
  await expect(group.locator('a[href="/fr/cartes/personnage/hanako-arasaka"]')).toBeVisible();
});
