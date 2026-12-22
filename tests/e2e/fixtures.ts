import { randomBytes } from "node:crypto";
import path from "node:path";
import { test as base, expect, type Page, type Request } from "@playwright/test";
import { createSession, registerAccount, SESSION_COOKIE } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireRunId, runClientIp, runEmailPrefix, SCREENSHOTS_DIR } from "./setup/paths";

export type TestAccount = {
  id: string;
  email: string;
  password: string;
  displayName: string;
};

type Fixtures = {
  /** Pose le cookie de session du compte dans le navigateur (false : compte créé, non connecté). */
  signedIn: boolean;
  /** Compte `@example.com` créé en base pour ce test et supprimé à la fin, même en cas d'échec. */
  account: TestAccount;
};

export const test = base.extend<Fixtures>({
  signedIn: [true, { option: true }],

  // Toutes les requêtes du navigateur portent l'IP fictive du run : les compteurs du limiteur créés
  // pendant les tests ont leur propre clé (supprimée à la fin), jamais celle de l'utilisateur.
  extraHTTPHeaders: async ({}, provide) => {
    await provide({ "x-forwarded-for": runClientIp(requireRunId()) });
  },

  // Suivi des requêtes dès la création de la page, pour que `settle` connaisse celles déjà parties.
  page: async ({ page }, provide) => {
    suivre(page);
    await provide(page);
  },

  account: async ({ context, baseURL, signedIn }, provide, testInfo) => {
    const suffix = `${testInfo.project.name}-${randomBytes(3).toString("hex")}`;
    const email = `${runEmailPrefix(requireRunId())}${suffix}@example.com`;
    const password = `e2e-${randomBytes(6).toString("hex")}`;
    const displayName = `E2E ${suffix}`;
    const user = await registerAccount({ email, password, displayName });
    try {
      if (signedIn) {
        const { token, expiresAt } = await createSession(user.id);
        await context.addCookies([
          {
            name: SESSION_COOKIE,
            value: token,
            url: baseURL,
            httpOnly: true,
            sameSite: "Lax",
            expires: Math.floor(expiresAt.getTime() / 1000),
          },
        ]);
      }
      await provide({ id: user.id, email, password, displayName });
    } finally {
      // Aucune requête du compte en vol pendant sa suppression (sinon erreurs côté serveur).
      await Promise.all(context.pages().map((page) => settle(page)));
      // Supprimer le compte emporte ses sessions, sa collection et ses decks (cascade).
      await prisma.user.deleteMany({ where: { id: user.id } });
    }
  },
});

export { expect };

// Requêtes en cours par page, hors préchargements des liens de Next (`next-router-prefetch`) : ceux-ci peuvent
// rester ouverts plus de 10 s en arrière-plan et faisaient attendre `networkidle` jusqu'au délai complet.
const enCours = new WeakMap<Page, Set<Request>>();

function suivre(page: Page) {
  const requetes = new Set<Request>();
  enCours.set(page, requetes);
  page.on("request", (requete) => {
    if (requete.headers()["next-router-prefetch"]) return;
    requetes.add(requete);
  });
  const fin = (requete: Request) => requetes.delete(requete);
  page.on("requestfinished", fin);
  page.on("requestfailed", fin);
  return requetes;
}

/** Attend la fin des requêtes de la page (préchargements de liens exclus), 10 s au plus, sans échouer. */
export async function settle(page: Page) {
  const requetes = enCours.get(page) ?? suivre(page);
  // Sans écouteur posé dès la création de la page (fenêtre ouverte par un lien), les requêtes déjà parties sont
  // inconnues : la fenêtre de calme de 500 ms ci-dessous (celle de `networkidle`) les couvre.
  await page.waitForLoadState("load", { timeout: 10_000 }).catch(() => undefined);
  const limite = Date.now() + 10_000;
  let calmeDepuis = Date.now();
  while (Date.now() < limite && !page.isClosed()) {
    if (requetes.size > 0) calmeDepuis = Date.now();
    else if (Date.now() - calmeDepuis >= 500) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** Capture pleine page dans tests/e2e/screenshots/<appareil>/<nom>.png, pour relecture (pas de comparaison). */
export async function snap(page: Page, name: string) {
  const project = test.info().project.name;
  // caret "initial" : par défaut Playwright masque le curseur en posant `caret-color: transparent` ; sous
  // charge, cela tombe pendant une hydratation tardive et WebKit signale un faux écart serveur/client.
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, project, `${name}.png`), fullPage: true, caret: "initial" });
}

/** La page ne défile pas horizontalement : rien ne déborde de la largeur de l'écran. */
export async function expectNoHorizontalScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, "la page défile horizontalement").toBeLessThanOrEqual(clientWidth);
}
