import { cardPhoto } from "../helpers/card-photo";
import { expect, expectNoHorizontalScroll, settle, snap, test } from "./fixtures";

// Alt Cunningham et Rogue Amendiares (Retail, anglais) : tirages dont le prix est dans le catalogue de test.
const ALT = "7b20d318-5d0c-41fd-8a50-2b53b944e9bc.webp";
const ROGUE = "9f251692-ea15-45d9-8fa3-5833453502c6.webp";

test("évaluation d'un lot depuis les paramètres : photo, prix total, prix par carte et courbe", async ({ page, account }) => {
  void account;
  await page.goto("/fr/parametres");
  await page.getByRole("link", { name: "Évaluer un lot de cartes" }).click();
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
  await expect(page.getByText("3 cartes reconnues")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("« notes.jpg » : photo illisible.")).toBeVisible();

  const rows = page.getByRole("listitem").filter({ has: page.getByRole("combobox") });
  await expect(rows).toHaveCount(3);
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
  await expect(page.getByText("2 cartes reconnues")).toBeVisible();
  expect(await amount(await total.textContent())).toBeLessThan(before);
});
