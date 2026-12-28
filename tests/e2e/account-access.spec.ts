import { prisma } from "@/lib/prisma";
import { expect, expectNoHorizontalScroll, settle, snap, test } from "./fixtures";

test("paramètres : le mot de passe se change, l'ancien est exigé", async ({ page, account }) => {
  await page.goto("/fr/parametres/compte");
  const next = "nouveau-mot-de-passe";
  await page.getByLabel("Mot de passe actuel").fill("faux");
  await page.getByLabel(/^Nouveau mot de passe/).fill(next);
  await page.getByRole("button", { name: "Changer le mot de passe" }).click();
  await expect(page.getByText("Mot de passe actuel incorrect.")).toBeVisible();
  await page.getByLabel("Mot de passe actuel").fill(account.password);
  await page.getByRole("button", { name: "Changer le mot de passe" }).click();
  await expect(page.getByText(/^Mot de passe changé/)).toBeVisible();
  await settle(page);
  await expectNoHorizontalScroll(page);
  await snap(page, "parametres-mot-de-passe");
});

test.describe("sans session", () => {
  test.use({ signedIn: false });

  test("lien reçu par e-mail : nouveau mot de passe, puis connexion directe", async ({ page, account }) => {
    const { createHash, randomBytes } = await import("node:crypto");
    const token = randomBytes(32).toString("base64url");
    // Supprimé avec le compte de test.
    await prisma.passwordReset.create({
      data: { userId: account.id, tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + 60_000) },
    });
    await page.goto(`/fr/connexion/mot-de-passe#${token}`);
    await page.getByLabel("Nouveau mot de passe").fill("nouveau-mot-de-passe");
    await expectNoHorizontalScroll(page);
    await snap(page, "mot-de-passe-nouveau");
    await page.getByRole("button", { name: "Enregistrer et me connecter" }).click();
    await expect(page).toHaveURL(/\/fr$/);
    await expect(page.getByText("Cartes uniques", { exact: true })).toBeVisible();
  });

  test("lien périmé : message et nouvelle demande proposée", async ({ page }) => {
    await page.goto("/fr/connexion/mot-de-passe#perime");
    await page.getByLabel("Nouveau mot de passe").fill("nouveau-mot-de-passe");
    await page.getByRole("button", { name: "Enregistrer et me connecter" }).click();
    await expect(page.getByText(/^Ce lien n’est plus valable/)).toBeVisible();
    await page.getByRole("link", { name: "Demander un nouveau lien" }).click();
    await expect(page.getByLabel("Adresse e-mail")).toBeVisible();
  });
});
