import { prisma } from "@/lib/prisma";
import { expect, expectNoHorizontalScroll, settle, snap, test } from "./fixtures";

/**
 * Page /admin/statistiques (cf. specs/admin/statistics) : refus pour un compte ordinaire ; pour un
 * administrateur, huit blocs, choix de la période gardé dans l'adresse, aucun défilement horizontal.
 * Le compte de test (supprimé par la fixture) ne devient administrateur que le temps du test.
 */
test("statistiques refusées à un compte ordinaire", async ({ page, account }) => {
  void account;
  await page.goto("/fr/admin/statistiques");
  await expect(page.getByText("Réservé aux administrateurs.")).toBeVisible();
});

test("statistiques d'un administrateur, période dans l'adresse", async ({ page, account }) => {
  await prisma.user.update({ where: { id: account.id }, data: { role: "admin" } });
  await page.goto("/fr/admin/statistiques");
  await expect(page.getByRole("heading", { level: 1, name: "Statistiques" })).toBeVisible();
  for (const title of ["Audience", "Usage", "Comptes", "Parcours", "Vercel Analytics", "Activité", "Tournois et boutiques", "Santé technique"]) {
    await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "30 jours" })).toHaveAttribute("aria-pressed", "true");

  const reloaded = page.waitForResponse((response) => response.url().includes("/api/admin/statistics?days=7"));
  await page.getByRole("button", { name: "7 jours" }).click();
  await reloaded;
  await expect(page.getByRole("button", { name: "7 jours" })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/jours=7/);

  // Détail d'un jour au survol de la courbe.
  const chart = page.getByRole("slider").first();
  await chart.hover();
  await expect(chart.locator("ul")).toBeVisible();

  await settle(page);
  await expectNoHorizontalScroll(page);
  await snap(page, "admin-statistics");
});

test("filtre d'audience gardé dans l'adresse et retirable", async ({ page, account }) => {
  await prisma.user.update({ where: { id: account.id }, data: { role: "admin" } });
  await page.goto("/fr/admin/statistiques?country=FR");
  const chip = page.getByRole("button", { name: "Retirer le filtre Pays : France" });
  await expect(chip).toBeVisible();
  const reloaded = page.waitForResponse((response) => response.url().includes("/api/admin/statistics") && !response.url().includes("country="));
  await chip.click();
  await reloaded;
  await expect(chip).toBeHidden();
  await expect(page).not.toHaveURL(/country=/);
});

test("carte des clics : réservée aux administrateurs, appareil au choix", async ({ page, account }) => {
  await page.goto("/fr/admin/statistiques/clics");
  await expect(page.getByText("Réservé aux administrateurs.")).toBeVisible();

  await prisma.user.update({ where: { id: account.id }, data: { role: "admin" } });
  await page.goto("/fr/admin/statistiques");
  await page.getByRole("link", { name: /Carte des clics/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Carte des clics" })).toBeVisible();
  const reloaded = page.waitForResponse((response) => response.url().includes("/api/admin/click-map") && response.url().includes("device=desktop"));
  await page.getByRole("button", { name: "Ordinateur" }).click();
  await reloaded;
  await expect(page.getByRole("button", { name: "Ordinateur" })).toHaveAttribute("aria-pressed", "true");
  await settle(page);
  await expectNoHorizontalScroll(page);
  await snap(page, "admin-click-map");
});
