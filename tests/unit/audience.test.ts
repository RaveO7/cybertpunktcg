import { describe, expect, it } from "vitest";
import { deviceOf, isBot, isExcludedPath, referrerDomain, routePath, utcDay } from "../../src/lib/audience/classify";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
const PIXEL = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36";
const ANDROID_TABLET = "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";

describe("isBot", () => {
  it("reconnaît les robots déclarés et les navigateurs pilotés", () => {
    expect(isBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBe(true);
    expect(isBot("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/131.0 Safari/537.36")).toBe(true);
    expect(isBot("Mozilla/5.0 Chrome-Lighthouse")).toBe(true);
    expect(isBot(null)).toBe(true);
  });

  it("laisse passer les navigateurs ordinaires", () => {
    for (const agent of [IPHONE, PIXEL, WINDOWS]) expect(isBot(agent)).toBe(false);
  });
});

describe("deviceOf", () => {
  it("distingue téléphone, tablette et ordinateur", () => {
    expect(deviceOf(IPHONE)).toBe("mobile");
    expect(deviceOf(PIXEL)).toBe("mobile");
    expect(deviceOf(IPAD)).toBe("tablet");
    expect(deviceOf(ANDROID_TABLET)).toBe("tablet");
    expect(deviceOf(WINDOWS)).toBe("desktop");
  });
});

describe("isExcludedPath", () => {
  it("exclut /admin et ses sous-pages seulement", () => {
    expect(isExcludedPath("/admin")).toBe(true);
    expect(isExcludedPath("/admin/statistiques")).toBe(true);
    expect(isExcludedPath("/administratif")).toBe(false);
    expect(isExcludedPath("/cartes")).toBe(false);
  });
});

describe("routePath", () => {
  it("retire paramètres et ancre", () => {
    expect(routePath("/cartes?q=johnny#x")).toBe("/cartes");
    expect(routePath("/")).toBe("/");
  });

  it("garde les slugs publics, masque jetons et identifiants", () => {
    expect(routePath("/cartes/adam-smasher")).toBe("/cartes/adam-smasher");
    expect(routePath("/boutiques/la-taverne")).toBe("/boutiques/la-taverne");
    expect(routePath("/classeur/s3cr3t-token/cartes")).toBe("/classeur/[token]/cartes");
    expect(routePath("/deck/s3cr3t")).toBe("/deck/[token]");
    expect(routePath("/tournois/invitation/s3cr3t")).toBe("/tournois/invitation/[token]");
    expect(routePath("/tournois/clx123")).toBe("/tournois/[id]");
  });

  it("préfère la route la plus précise", () => {
    expect(routePath("/tournois/publics")).toBe("/tournois/publics");
    expect(routePath("/cartes/extension/wcn")).toBe("/cartes/extension/wcn");
  });

  it("refuse un chemin hors du site", () => {
    expect(routePath("/n-importe-quoi/x/y")).toBeNull();
    expect(routePath("//evil.example")).toBeNull();
  });
});

describe("referrerDomain", () => {
  it("réduit une source externe à son domaine sans www", () => {
    expect(referrerDomain("https://www.google.com/search?q=x", "cybertpunktcg.vercel.app")).toBe("google.com");
  });

  it("ignore le site lui-même, une source absente ou illisible", () => {
    expect(referrerDomain("https://cybertpunktcg.vercel.app/fr/cartes", "cybertpunktcg.vercel.app")).toBeNull();
    expect(referrerDomain("http://localhost:3000/fr", "localhost:3000")).toBeNull();
    expect(referrerDomain(undefined, "cybertpunktcg.vercel.app")).toBeNull();
    expect(referrerDomain("pas une url", "cybertpunktcg.vercel.app")).toBeNull();
  });
});

describe("utcDay", () => {
  it("donne le jour UTC", () => {
    expect(utcDay(new Date("2026-12-05T23:30:00-02:00"))).toBe("2026-12-06");
  });
});
