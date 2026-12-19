import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { marketplaceLinks } from "../../src/lib/marketplace-links";
import type { CardDTO, PrintingDTO } from "../../src/lib/types";

const card = { canonicalName: "Johnny Silverhand", name: "Johnny Silverhand" } as CardDTO;
const printing = { externalId: "WNC-001-fr", localizedName: "Johnny Silverhand FR" } as PrintingDTO;

function byId(links: ReturnType<typeof marketplaceLinks>, id: string) {
  return links.find((link) => link.id === id);
}

describe("marketplaceLinks", () => {
  it("sans identifiants : eBay sans suivi, CardNexus en recherche directe, rien de sponsorisé", () => {
    const links = marketplaceLinks(card, printing, "fr", "EUR", {});
    const ebay = new URL(byId(links, "ebay")!.href);
    assert.equal(ebay.host, "www.ebay.fr");
    assert.equal(ebay.searchParams.get("_nkw"), "Johnny Silverhand FR Cyberpunk TCG");
    assert.equal(ebay.searchParams.get("campid"), null);
    const cardnexus = new URL(byId(links, "cardnexus")!.href);
    assert.equal(cardnexus.origin + cardnexus.pathname, "https://cardnexus.com/fr/search");
    assert.equal(cardnexus.searchParams.get("game"), "cyberpunk");
    assert.equal(cardnexus.searchParams.get("q"), "Johnny Silverhand");
    assert.ok(links.every((link) => !link.sponsored));
  });

  it("eBay porte la campagne EPN et la rotation du site de la langue", () => {
    const links = marketplaceLinks(card, printing, "de", "EUR", { ebayCampaignId: " 5338000000 " });
    const ebay = byId(links, "ebay")!;
    const url = new URL(ebay.href);
    assert.equal(url.host, "www.ebay.de");
    assert.equal(url.searchParams.get("campid"), "5338000000");
    assert.equal(url.searchParams.get("mkrid"), "707-53477-19255-0");
    assert.equal(url.searchParams.get("mkcid"), "1");
    assert.equal(url.searchParams.get("mkevt"), "1");
    assert.equal(url.searchParams.get("customid"), "WNC-001-fr");
    assert.equal(ebay.sponsored, true);
  });

  it("langue sans site eBay dédié : ebay.com et rotation US", () => {
    const url = new URL(byId(marketplaceLinks(card, printing, "en", "EUR", { ebayCampaignId: "1" }), "ebay")!.href);
    assert.equal(url.host, "www.ebay.com");
    assert.equal(url.searchParams.get("mkrid"), "711-53200-19255-0");
  });

  it("CardNexus sans langue dédiée : version anglaise", () => {
    const url = new URL(byId(marketplaceLinks(card, printing, "de", "EUR", {}), "cardnexus")!.href);
    assert.equal(url.pathname, "/en/search");
  });

  it("CardNexus : lien d'affiliation avec le nom anglais, juste après eBay", () => {
    const links = marketplaceLinks(card, printing, "fr", "EUR", { cardnexusPartnerId: "1111" });
    const cardnexus = byId(links, "cardnexus")!;
    assert.equal(cardnexus.href, "https://af.cardnexus.link/1111/Johnny%20Silverhand");
    assert.equal(cardnexus.sponsored, true);
    assert.deepEqual(links.map((link) => link.id), ["cardmarket", "ebay", "cardnexus", "leboncoin", "vinted"]);
  });

  it("en dollars : TCGplayer remplace CardNexus, fiche produit si l'identifiant est connu", () => {
    const links = marketplaceLinks(card, { ...printing, tcgplayerProductId: 612345 }, "en", "USD", {});
    assert.equal(byId(links, "cardnexus"), undefined);
    const tcgplayer = byId(links, "tcgplayer")!;
    assert.equal(tcgplayer.href, "https://www.tcgplayer.com/product/612345");
    assert.equal(tcgplayer.sponsored, false);
  });

  it("en dollars sans identifiant produit : recherche par nom anglais dans le jeu", () => {
    const url = new URL(byId(marketplaceLinks(card, { ...printing, tcgplayerProductId: null }, "fr", "USD", {}), "tcgplayer")!.href);
    assert.equal(url.pathname, "/search/cyberpunk-tcg/product");
    assert.equal(url.searchParams.get("q"), "Johnny Silverhand");
  });

  it("affiliation TCGplayer : la page visée passe en paramètre u, lien sponsorisé", () => {
    const links = marketplaceLinks(card, { ...printing, tcgplayerProductId: 612345 }, "en", "USD", {
      tcgplayerAffiliateUrl: " https://partner.tcgplayer.com/c/1/2/3 ",
    });
    const url = new URL(byId(links, "tcgplayer")!.href);
    assert.equal(url.origin + url.pathname, "https://partner.tcgplayer.com/c/1/2/3");
    assert.equal(url.searchParams.get("u"), "https://www.tcgplayer.com/product/612345");
    assert.equal(byId(links, "tcgplayer")!.sponsored, true);
    const withQuery = marketplaceLinks(card, printing, "en", "USD", { tcgplayerAffiliateUrl: "https://partner.tcgplayer.com/c/1/2/3?subId1=app" });
    const tracked = new URL(byId(withQuery, "tcgplayer")!.href);
    assert.equal(tracked.searchParams.get("subId1"), "app");
    assert.ok(tracked.searchParams.get("u")?.startsWith("https://www.tcgplayer.com/"));
  });

  it("en euros et en livres : CardNexus, jamais TCGplayer", () => {
    for (const currency of ["EUR", "GBP"] as const) {
      const links = marketplaceLinks(card, printing, "fr", currency, { tcgplayerAffiliateUrl: "https://partner.tcgplayer.com/c/1/2/3" });
      assert.ok(byId(links, "cardnexus"));
      assert.equal(byId(links, "tcgplayer"), undefined);
    }
  });
});
