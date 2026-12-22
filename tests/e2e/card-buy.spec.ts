import { prisma } from "@/lib/prisma";
import { expect, settle, snap, test } from "./fixtures";

/**
 * Achat CardNexus depuis la fiche publique (spec catalog/public-cards) : bouton principal et un lien par impression.
 * Lien affilié si l'identifiant partenaire est configuré, recherche CardNexus sinon. Aucune donnée créée.
 */
test.use({ signedIn: false });

const CARDNEXUS = /^https:\/\/(cardnexus\.com\/fr\/search\?game=cyberpunk&q=Rebecca|af\.cardnexus\.link\/[^/]+\/)/;

test("fiche carte : « Acheter » et un lien CardNexus par impression, ouverts dans un nouvel onglet", async ({ page }) => {
  await page.goto("/fr/cartes/rebecca-having-a-moment");
  const buy = page.getByRole("link", { name: /^Acheter .+ sur CardNexus$/ }).first();
  await expect(buy).toHaveText("Acheter sur CardNexus");
  await expect(buy).toHaveAttribute("href", CARDNEXUS);
  await expect(buy).toHaveAttribute("target", "_blank");
  await expect(buy).toHaveAttribute("rel", /noopener/);

  const rows = page.locator("table tbody tr");
  const perPrinting = rows.getByRole("link", { name: /sur CardNexus$/ });
  await expect(perPrinting).toHaveCount(await rows.count());
  await expect(perPrinting.first()).toHaveAttribute("href", CARDNEXUS);
});

test("fiche carte : chaque clic d'achat CardNexus est mesuré, bouton principal comme clic du milieu", async ({ page, context }) => {
  // Pas de sortie vers CardNexus pendant le test.
  await context.route(/^https:\/\/(cardnexus\.com|af\.cardnexus\.link)\//, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "" }));
  await page.goto("/fr/cartes/rebecca-having-a-moment");
  await settle(page);
  const measured = () => page.waitForRequest((request) => request.url().endsWith("/api/stats/outbound") && request.method() === "POST");

  const fromButton = measured();
  await page.getByRole("link", { name: /^Acheter .+ sur CardNexus$/ }).first().click();
  expect((await fromButton).postDataJSON()).toEqual({ placement: "card", card: "rebecca-having-a-moment", locale: "fr" });

  const fromPrinting = measured();
  await page.locator("table tbody tr").first().getByRole("link", { name: /sur CardNexus$/ }).click({ button: "middle" });
  expect((await fromPrinting).postDataJSON()).toEqual({ placement: "printing", card: "rebecca-having-a-moment", locale: "fr" });
});

test.describe("liste de souhaits", () => {
  test.use({ signedIn: true });

  test("le lien CardNexus d'un souhait est mesuré, les autres sites non", async ({ page, context, account }) => {
    await context.route(/^https:\/\/(cardnexus\.com|af\.cardnexus\.link)\//, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "" }));
    const printing = await prisma.printing.findFirstOrThrow({
      where: { isActive: true, language: "en" },
      orderBy: { id: "asc" },
      select: { id: true, card: { select: { slug: true } } },
    });
    await prisma.wishlistItem.create({ data: { userId: account.id, printingId: printing.id } });
    await page.goto("/fr/souhaits");
    await settle(page);
    const links = page.getByRole("navigation", { name: /^Acheter / }).first();
    await expect(links.getByRole("link", { name: "eBay" })).not.toHaveAttribute("data-buy-placement");
    const measured = page.waitForRequest((request) => request.url().endsWith("/api/stats/outbound"));
    await links.getByRole("link", { name: "CardNexus" }).click();
    expect((await measured).postDataJSON()).toEqual({ placement: "wishlist", card: printing.card.slug, locale: "fr" });
  });
});

test.describe("fenêtre de carte de l'application", () => {
  test.use({ signedIn: true });

  test("bouton « Acheter sur CardNexus » mesuré comme emplacement modal", async ({ page, context, account }) => {
    void account;
    await context.route(/^https:\/\/(cardnexus\.com|af\.cardnexus\.link)\//, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "" }));
    const printing = await prisma.printing.findFirstOrThrow({
      where: { isActive: true, language: "en", card: { slug: "rebecca-having-a-moment" } },
      select: { id: true },
    });
    await page.goto(`/fr/cards?printing=${printing.id}`);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await settle(page);
    const buy = dialog.getByRole("link", { name: "Acheter sur CardNexus" });
    await expect(buy).toHaveAttribute("target", "_blank");
    await buy.scrollIntoViewIfNeeded();
    await snap(page, "fenetre-carte-acheter");
    const measured = page.waitForRequest((request) => request.url().endsWith("/api/stats/outbound"));
    await buy.click();
    expect((await measured).postDataJSON()).toEqual({ placement: "modal", card: "rebecca-having-a-moment", locale: "fr" });
  });
});
