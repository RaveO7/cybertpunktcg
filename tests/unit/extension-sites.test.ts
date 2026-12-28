/** Extension de navigateur : pages et photos acceptées, autorisations demandées, textes dans toutes les langues. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "vitest";
import { buildManifest } from "../../extension/manifest";
import { isListingPage, isPhotoUrl, isReadableLink } from "../../extension/src/sites";
import { LOCALES } from "../../src/i18n/config";

describe("isListingPage", () => {
  it("accepte une annonce Leboncoin, Vinted ou eBay, dans tous les pays", () => {
    for (const url of [
      "https://www.leboncoin.fr/ad/jeux_jouets/123",
      "https://www.vinted.fr/items/123-lot-de-cartes",
      "https://www.vinted.co.uk/items/123",
      "https://www.ebay.fr/itm/123?var=1",
      "https://www.ebay.co.uk/itm/123",
      "https://www.befr.ebay.be/itm/123",
    ])
      assert.ok(isListingPage(new URL(url)), url);
  });

  it("refuse les autres pages de ces sites et les autres sites", () => {
    for (const url of [
      "https://www.leboncoin.fr/recherche?text=cyberpunk",
      "https://www.vinted.fr/catalog",
      "https://www.ebay.fr/sch/i.html",
      "https://www.vinted.fr.example.com/items/123",
      "https://faux-ebay.fr/itm/123",
      "http://www.ebay.fr/itm/123",
      "chrome://extensions/",
    ])
      assert.ok(!isListingPage(new URL(url)), url);
  });
});

describe("isPhotoUrl", () => {
  it("n'accepte que les serveurs de photos de ces sites, en HTTPS", () => {
    for (const url of ["https://img.leboncoin.fr/api/v1/a.jpg?rule=ad-large", "https://images1.vinted.net/t/a.webp?s=b", "https://i.ebayimg.com/images/g/a/s-l1600.jpg"])
      assert.ok(isPhotoUrl(url), url);
    for (const url of ["http://img.leboncoin.fr/a", "https://ebayimg.com.example.com/a", "https://fauxvinted.net/a", "https://127.0.0.1/a", "pas une adresse"])
      assert.ok(!isPhotoUrl(url), url);
  });
});

describe("isReadableLink", () => {
  it("n'ouvre qu'une annonce d'un site couvert par les autorisations", () => {
    assert.ok(isReadableLink("https://www.leboncoin.fr/ad/jeux_jouets/123"));
    assert.ok(isReadableLink("https://leboncoin.fr/ad/jeux_jouets/123"));
    for (const url of [
      "https://www.leboncoin.fr/compte",
      "http://www.leboncoin.fr/ad/jeux_jouets/123",
      "https://fauxleboncoin.fr/ad/jeux_jouets/123",
      "https://www.vinted.fr/items/123",
      "pas une adresse",
    ])
      assert.ok(!isReadableLink(url), url);
  });
});

describe("manifeste", () => {
  it("ne demande un accès permanent qu'aux photos et au site", () => {
    const manifest = buildManifest("https://site.example.com");
    assert.deepEqual(manifest.host_permissions, ["https://*.leboncoin.fr/*", "https://*.vinted.net/*", "https://*.ebayimg.com/*"]);
    assert.deepEqual(manifest.content_scripts?.[0].matches, ["https://site.example.com/*"]);
  });

  it("mêmes textes dans toutes les langues du site", () => {
    const folder = new URL("../../extension/_locales/", import.meta.url);
    const keys = (locale: string) => Object.keys(JSON.parse(readFileSync(new URL(`${locale}/messages.json`, folder), "utf8")));
    assert.deepEqual(readdirSync(folder).sort(), [...LOCALES].sort());
    for (const locale of LOCALES) assert.deepEqual(keys(locale), keys("fr"), locale);
  });
});
