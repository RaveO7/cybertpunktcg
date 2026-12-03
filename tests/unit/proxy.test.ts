import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { describe, it } from "vitest";
import { proxy } from "../../src/proxy";

const ORIGIN = "https://tcg.example.com";

function request(path: string, cookies: Record<string, string> = {}, headers: Record<string, string> = {}) {
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
  return new NextRequest(`${ORIGIN}${path}`, { headers: { ...headers, ...(cookie ? { cookie } : {}) } });
}

const SESSION = { cptcg_session: "jeton" };

function location(response: Response) {
  const value = response.headers.get("location");
  return value ? value.replace(ORIGIN, "") : null;
}

function rewrite(response: Response) {
  const value = response.headers.get("x-middleware-rewrite");
  return value ? value.replace(ORIGIN, "") : null;
}

describe("proxy : langue de l'URL", () => {
  it("URL publique : servie par la page interne de sa langue, sans redirection", () => {
    assert.equal(rewrite(proxy(request("/fr/cartes/v-streetkid"))), "/fr/cartes/v-streetkid");
    assert.equal(rewrite(proxy(request("/de/karten/v-streetkid"))), "/de/cartes/v-streetkid");
    assert.equal(rewrite(proxy(request("/fr"))), "/fr");
    assert.equal(rewrite(proxy(request("/it?ref=a"))), "/it?ref=a");
  });

  it("lien sans langue : redirection définitive vers la même page en anglais", () => {
    const response = proxy(request("/cards/v-streetkid?ref=a"));
    assert.equal(response.status, 308);
    assert.equal(location(response), "/en/cards/v-streetkid?ref=a");
    assert.equal(location(proxy(request("/"))), "/en");
    assert.equal(location(proxy(request("/?ref=a"))), "/en?ref=a");
    assert.equal(location(proxy(request("/decks", SESSION))), "/en/decks");
    // Anciens segments français : même page, adresse anglaise.
    assert.equal(location(proxy(request("/cartes/v-streetkid"))), "/en/cards/v-streetkid");
    assert.equal(location(proxy(request("/mentions-legales"))), "/en/legal-notice");
    assert.equal(location(proxy(request("/tournois/publics/abc"))), "/en/tournaments/abc");
    // Page inconnue : « /en » + le chemin, qui affichera la 404 anglaise.
    assert.equal(location(proxy(request("/xyz"))), "/en/xyz");
  });

  it("/cards : explorateur en français, liste des cartes en anglais", () => {
    assert.equal(rewrite(proxy(request("/fr/cards"))), "/fr/cards");
    assert.equal(rewrite(proxy(request("/en/cards"))), "/en/cartes");
    assert.equal(rewrite(proxy(request("/de/explorer?q=v"))), "/de/cards?q=v");
  });

  it("visiteur et robot : jamais redirigés, même avec une préférence enregistrée", () => {
    const visitor = proxy(request("/fr/cartes/v-streetkid", { "cptcg-locale": "de" }));
    assert.equal(visitor.status, 200);
    assert.equal(location(visitor), null);
    const bot = proxy(request("/fr/cartes/v-streetkid", {}, { "user-agent": "Googlebot/2.1", "accept-language": "de-DE" }));
    assert.equal(bot.status, 200);
    assert.equal(rewrite(bot), "/fr/cartes/v-streetkid");
  });

  it("utilisateur connecté germanophone : même page dans sa langue", () => {
    const response = proxy(request("/fr/cartes/v-streetkid", { ...SESSION, "cptcg-locale": "de" }));
    assert.equal(response.status, 307);
    assert.equal(location(response), "/de/karten/v-streetkid");
    assert.equal(location(proxy(request("/fr/decks?tab=a", { ...SESSION, "cptcg-locale": "es" }))), "/es/decks?tab=a");
    assert.equal(location(proxy(request("/en/cards", { ...SESSION, "cptcg-locale": "fr" }))), "/fr/cartes");
  });

  it("utilisateur connecté déjà dans sa langue, ou sans préférence : pas de redirection", () => {
    assert.equal(rewrite(proxy(request("/de/decks", { ...SESSION, "cptcg-locale": "de" }))), "/de/decks");
    assert.equal(rewrite(proxy(request("/fr/decks", SESSION))), "/fr/decks");
  });

  it("chemin technique non traduit : redirection définitive vers l'URL publique", () => {
    const response = proxy(request("/de/cards/v-streetkid"));
    assert.equal(response.status, 308);
    assert.equal(location(response), "/de/karten/v-streetkid");
    assert.equal(location(proxy(request("/de/cartes/v-streetkid"))), "/de/karten/v-streetkid");
  });

  it("langue inconnue : aucune page (404 servie par l'application)", () => {
    const response = proxy(request("/nl/cards"));
    assert.equal(rewrite(response), null);
    assert.equal(location(response), "/en/nl/cards");
  });

  it("annuaires réservés aux comptes : visiteur renvoyé vers l'accueil de sa langue", () => {
    assert.equal(location(proxy(request("/fr/tournois/publics"))), "/fr#tournois");
    assert.equal(location(proxy(request("/de/boutiques"))), "/de#shops");
    assert.equal(location(proxy(request("/it/comment-jouer"))), "/it");
    assert.equal(rewrite(proxy(request("/de/boutiques", SESSION))), "/de/boutiques");
  });

  it("ancien annuaire des tournois : compte connecté renvoyé vers la page Tournois, filtres compris", () => {
    const response = proxy(request("/fr/tournois/publics?country=FR", SESSION));
    assert.equal(response.status, 307);
    assert.equal(location(response), "/fr/tournois?country=FR");
    assert.equal(rewrite(proxy(request("/fr/tournois/publics/abc", SESSION))), "/fr/tournois/publics/abc");
  });

  it("accueil : tableau de bord pour un compte connecté, présentation pour un visiteur", () => {
    assert.equal(rewrite(proxy(request("/fr", SESSION))), "/fr/tableau-de-bord");
    assert.equal(rewrite(proxy(request("/de?ref=a", SESSION))), "/de/tableau-de-bord?ref=a");
    assert.equal(rewrite(proxy(request("/fr"))), "/fr");
  });

  it("page marquée selon la session, pour le service worker", () => {
    assert.equal(proxy(request("/fr", SESSION)).headers.get("x-cptcg-session"), "1");
    assert.equal(proxy(request("/fr")).headers.get("x-cptcg-session"), "0");
  });

  it("pays de connexion transmis dans un cookie", () => {
    const response = proxy(request("/", {}, { "x-vercel-ip-country": "es" }));
    assert.equal(response.cookies.get("cptcg-country")?.value, "ES");
  });
});

describe("proxy : indicateur de session lisible par le script du <head>", () => {
  const hintLine = (response: Response) =>
    response.headers.getSetCookie().find((line) => line.startsWith("cptcg_signed=")) ?? "";

  it("posé quand la session est là et l'indicateur absent, lisible par le script (pas httpOnly)", () => {
    const line = hintLine(proxy(request("/fr/cards", SESSION)));
    assert.ok(line.startsWith("cptcg_signed=1"));
    assert.doesNotMatch(line, /httponly/i);
    assert.match(line, /Path=\//);
  });

  it("retiré quand la session a disparu", () => {
    const line = hintLine(proxy(request("/fr/cards", { cptcg_signed: "1" })));
    assert.ok(line.startsWith("cptcg_signed=;"));
    assert.match(line, /Expires=Thu, 01 Jan 1970|Max-Age=0/i);
  });

  it("aucune écriture quand l'indicateur correspond déjà à la session", () => {
    assert.equal(hintLine(proxy(request("/fr/cards", { ...SESSION, cptcg_signed: "1" }))), "");
    assert.equal(hintLine(proxy(request("/fr/cartes/v-streetkid"))), "");
  });
});
