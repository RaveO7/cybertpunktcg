import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { CARDNEXUS_CART_WIZARD_URL, cardnexusCart, cardnexusHref, marketplaceLinks, tcgplayerMassEntry } from "../../src/lib/marketplace-links";
import type { CardDTO, PrintingDTO } from "../../src/lib/types";

const card = { canonicalName: "Johnny Silverhand", name: "Johnny Silverhand" } as CardDTO;
const printing = { externalId: "WNC-001-fr", localizedName: "Johnny Silverhand FR", cardmarketProductId: null } as PrintingDTO;

function byId(links: ReturnType<typeof marketplaceLinks>, id: string) {
  return links.find((link) => link.id === id);
}

describe("marketplaceLinks", () => {
  it("sans identifiants : eBay sans suivi, CardNexus en recherche directe, rien de sponsorisé", () => {
    const links = marketplaceLinks(card, printing, "fr", "EUR", {});
    const ebay = new URL(byId(links, "ebay")!.href);
    assert.equal(ebay.host, "www.ebay.fr");
    assert.equal(ebay.searchParams.get("_nkw"), "Johnny Silverhand Cyberpunk TCG");
    assert.equal(ebay.searchParams.get("campid"), null);
    const cardnexus = new URL(byId(links, "cardnexus")!.href);
    assert.equal(cardnexus.origin + cardnexus.pathname, "https://cardnexus.com/fr/search");
    assert.equal(cardnexus.searchParams.get("game"), "cyberpunk");
    assert.equal(cardnexus.searchParams.get("q"), "Johnny Silverhand");
    assert.ok(links.every((link) => !link.sponsored));
  });

  it("recherches au nom anglais : Cardmarket au format « Nom - Sous-titre », eBay sans tiret, revente au nom principal", () => {
    const legend = { canonicalName: "Adam Smasher — Ender of Legends", name: "Adam Smasher — Ender of Legends" } as CardDTO;
    const french = { ...printing, localizedName: "Adam Smasher — Acheveur De Légendes" };
    const links = marketplaceLinks(legend, french, "fr", "EUR", {});
    assert.equal(new URL(byId(links, "cardmarket")!.href).searchParams.get("searchString"), "Adam Smasher - Ender of Legends");
    assert.equal(new URL(byId(links, "ebay")!.href).searchParams.get("_nkw"), "Adam Smasher Ender of Legends Cyberpunk TCG");
    assert.equal(new URL(byId(links, "leboncoin")!.href).searchParams.get("text"), "Adam Smasher Cyberpunk TCG");
    assert.equal(new URL(byId(links, "vinted")!.href).searchParams.get("search_text"), "Adam Smasher Cyberpunk TCG");
  });

  it("Leboncoin seulement en français (site uniquement français)", () => {
    assert.ok(byId(marketplaceLinks(card, printing, "fr", "EUR", {}), "leboncoin"));
    for (const locale of ["en", "de", "es", "it"]) assert.equal(byId(marketplaceLinks(card, printing, locale, "EUR", {}), "leboncoin"), undefined);
  });

  it("Vinted en anglais : site britannique (le site américain n'a presque aucune annonce)", () => {
    assert.equal(new URL(byId(marketplaceLinks(card, printing, "en", "EUR", {}), "vinted")!.href).host, "www.vinted.co.uk");
  });

  it("produit scellé dont le nom contient déjà le jeu : pas de « Cyberpunk TCG » en double", () => {
    const box = { canonicalName: "Cyberpunk TCG Booster Box", name: "Cyberpunk TCG Booster Box" } as CardDTO;
    const links = marketplaceLinks(box, printing, "fr", "EUR", {});
    assert.equal(new URL(byId(links, "vinted")!.href).searchParams.get("search_text"), "Cyberpunk TCG Booster Box");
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

  it("CardNexus : lien produit par id Cardmarket quand l'impression est cotée", () => {
    const links = marketplaceLinks(card, { ...printing, cardmarketProductId: 812345 }, "fr", "EUR", { cardnexusPartnerId: "1111" });
    assert.equal(byId(links, "cardnexus")!.href, "https://af.cardnexus.link/1111/cm/812345");
  });
});

describe("cardnexusHref", () => {
  const target = { englishName: "Johnny Silverhand", cardmarketProductId: 812345 };

  it("identifiant partenaire et id Cardmarket : lien produit affilié", () => {
    assert.deepEqual(cardnexusHref(target, "fr", { cardnexusPartnerId: " 1111 " }), {
      href: "https://af.cardnexus.link/1111/cm/812345",
      sponsored: true,
    });
  });

  it("sans id Cardmarket : recherche affiliée par nom anglais", () => {
    const link = cardnexusHref({ ...target, cardmarketProductId: null }, "fr", { cardnexusPartnerId: "1111" });
    assert.deepEqual(link, { href: "https://af.cardnexus.link/1111/Johnny%20Silverhand", sponsored: true });
  });

  it("sans identifiant partenaire : recherche publique, même avec un id Cardmarket", () => {
    const fr = new URL(cardnexusHref(target, "fr", {}).href);
    assert.equal(fr.origin + fr.pathname, "https://cardnexus.com/fr/search");
    assert.equal(fr.searchParams.get("q"), "Johnny Silverhand");
    const de = cardnexusHref(target, "de", { cardnexusPartnerId: "  " });
    assert.equal(new URL(de.href).pathname, "/en/search");
    assert.equal(de.sponsored, false);
  });
});

describe("cardnexusCart", () => {
  it("une ligne par produit, quantités additionnées, ordre conservé", () => {
    const cart = cardnexusCart(
      [
        { cardmarketProductId: 812345, quantity: 2 },
        { cardmarketProductId: 799001, quantity: 1 },
        { cardmarketProductId: 812345, quantity: 1 },
      ],
      { cardnexusPartnerId: "1111" },
    );
    assert.deepEqual(cart, { href: "https://af.cardnexus.link/1111/products/cm/812345.3~799001.1", excludedCopies: 0 });
  });

  it("cartes sans id Cardmarket : exclues et comptées", () => {
    const cart = cardnexusCart(
      [
        { cardmarketProductId: null, quantity: 2 },
        { cardmarketProductId: 5, quantity: 1 },
      ],
      { cardnexusPartnerId: "1111" },
    );
    assert.deepEqual(cart, { href: "https://af.cardnexus.link/1111/products/cm/5.1", excludedCopies: 2 });
  });

  it("au-delà de 400 lignes : les suivantes sont exclues et comptées", () => {
    const items = Array.from({ length: 402 }, (_, index) => ({ cardmarketProductId: index + 1, quantity: 2 }));
    const cart = cardnexusCart(items, { cardnexusPartnerId: "1111" })!;
    assert.equal(cart.href.split("/products/cm/")[1].split("~").length, 400);
    assert.equal(cart.excludedCopies, 4);
  });

  it("sans identifiant partenaire ou sans aucun id : pas de lien panier (repli)", () => {
    assert.equal(cardnexusCart([{ cardmarketProductId: 5, quantity: 1 }], {}), null);
    assert.equal(cardnexusCart([{ cardmarketProductId: null, quantity: 1 }], { cardnexusPartnerId: "1111" }), null);
  });

  it("page Cart Wizard du repli", () => {
    assert.equal(CARDNEXUS_CART_WIZARD_URL, "https://cardnexus.com/cart-wizard");
  });
});

describe("tcgplayerMassEntry", () => {
  const text = "2 Adam Smasher — Ender of Legends\n1 (Don't Fear) The Reaper";

  it("liste du jeu Cyberpunk, une entrée par ligne, tiret de TCGplayer", () => {
    const link = tcgplayerMassEntry(text, {});
    const url = new URL(link.href);
    assert.equal(url.origin + url.pathname, "https://www.tcgplayer.com/massentry");
    assert.equal(url.searchParams.get("productline"), "Cyberpunk TCG");
    assert.equal(url.searchParams.get("c"), "2 Adam Smasher - Ender of Legends||1 (Don't Fear) The Reaper");
    assert.equal(link.sponsored, false);
  });

  it("affiliation : la page Mass Entry passe en paramètre u, lien sponsorisé", () => {
    const link = tcgplayerMassEntry(text, { tcgplayerAffiliateUrl: "https://partner.tcgplayer.com/c/1/2/3" });
    const target = new URL(new URL(link.href).searchParams.get("u")!);
    assert.equal(target.pathname, "/massentry");
    assert.equal(target.searchParams.get("c"), "2 Adam Smasher - Ender of Legends||1 (Don't Fear) The Reaper");
    assert.equal(link.sponsored, true);
  });
});
