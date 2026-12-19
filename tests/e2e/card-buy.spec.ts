import { expect, test } from "./fixtures";

/**
 * Achat CardNexus depuis la fiche publique (spec catalog/public-cards) : bouton principal et un lien par impression.
 * Lien affilié si l'identifiant partenaire est configuré, recherche CardNexus sinon. Aucune donnée créée.
 */
test.use({ signedIn: false });

const CARDNEXUS = /^https:\/\/(cardnexus\.com\/fr\/search\?game=cyberpunk&q=Rebecca|af\.cardnexus\.link\/[^/]+\/)/;

test("fiche carte : « Acheter » et un lien CardNexus par impression, ouverts dans un nouvel onglet", async ({ page }) => {
  await page.goto("/fr/cartes/rebecca-having-a-moment");
  const buy = page.getByRole("link", { name: /^Acheter .+ sur CardNexus$/ }).first();
  await expect(buy).toHaveText("Acheter");
  await expect(buy).toHaveAttribute("href", CARDNEXUS);
  await expect(buy).toHaveAttribute("target", "_blank");
  await expect(buy).toHaveAttribute("rel", /noopener/);

  const rows = page.locator("table tbody tr");
  const perPrinting = rows.getByRole("link", { name: /sur CardNexus$/ });
  await expect(perPrinting).toHaveCount(await rows.count());
  await expect(perPrinting.first()).toHaveAttribute("href", CARDNEXUS);
});
