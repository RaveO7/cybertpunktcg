/** Lecture d'une adresse donnée par un membre : jamais une machine interne (SSRF). */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { listingPhotoSchema, listingSchema } from "../../src/lib/api-schemas";
import { fetchPublic, isFetchableUrl, isPublicAddress } from "../../src/lib/listing/public-fetch";

describe("isPublicAddress", () => {
  it("accepte les adresses publiques", () => {
    for (const address of ["8.8.8.8", "172.32.0.1", "2606:4700::1111", "2a00:1450:4007:80e::200e"]) assert.ok(isPublicAddress(address), address);
  });

  it("refuse les adresses locales, privées, de métadonnées et les IPv4 déguisées en IPv6", () => {
    const refused = [
      "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255",
      "::1", "::", "fe80::1", "fd00:ec2::254", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:0:7f00:1::", "2001:db8::1",
      "pas une adresse",
    ];
    for (const address of refused) assert.ok(!isPublicAddress(address), address);
  });
});

describe("isFetchableUrl", () => {
  it("n'accepte que HTTPS sur un nom de domaine, sans port ni identifiants", () => {
    assert.ok(isFetchableUrl(new URL("https://www.vinted.fr/items/1")));
    for (const url of ["http://a.example.com", "https://127.0.0.1", "https://2130706433", "https://[::1]", "https://a.example.com:8443", "https://moi:mdp@a.example.com", "ftp://a.example.com"])
      assert.ok(!isFetchableUrl(new URL(url)), url);
  });
});

describe("fetchPublic", () => {
  it("refuse au moment de la connexion un nom de domaine qui mène à une adresse interne", async () => {
    const response = await fetchPublic(new URL("https://localhost/"), { accept: "text/html", maxBytes: 1000 });
    assert.deepEqual(response, { status: "error", reason: "Adresse interne refusée : localhost" });
  });
});

describe("lien collé", () => {
  const link = (value: string) => {
    const parsed = listingSchema.safeParse({ link: value });
    return parsed.success ? parsed.data.link.href : null;
  };

  it("retrouvé dans le texte partagé par une application, avec ou sans https", () => {
    assert.equal(link("Regarde : https://www.leboncoin.fr/ad/jeux/1 !"), "https://www.leboncoin.fr/ad/jeux/1");
    assert.equal(link(" www.vinted.fr/items/1-lot "), "https://www.vinted.fr/items/1-lot");
    assert.equal(link("http://www.ebay.fr/itm/1"), "https://www.ebay.fr/itm/1");
  });

  it("refusé s'il n'y en a pas ou s'il vise une machine", () => {
    for (const value of ["", "mon lot de cartes", "https://192.168.1.1/admin", "https://[::1]/"]) assert.equal(link(value), null, value);
    assert.ok(!listingPhotoSchema.safeParse({ url: "file:///etc/passwd" }).success);
  });
});
