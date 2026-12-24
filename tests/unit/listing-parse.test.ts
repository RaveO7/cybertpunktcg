/** Photos trouvées dans la page d'une annonce : Leboncoin, JSON-LD, Open Graph (aucun réseau). */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { parseListing } from "../../src/lib/listing/parse";

const PAGE = new URL("https://annonces.example.com/ad/1");
const jsonLd = (value: unknown) => `<script type="application/ld+json">${JSON.stringify(value)}</script>`;

describe("parseListing", () => {
  it("Leboncoin : toutes les photos en grand, plutôt que la seule image d'aperçu", () => {
    const data = { props: { pageProps: { ad: { images: { urls: ["https://img.example.com/1?s", "https://img.example.com/2?s"], urls_large: ["https://img.example.com/1", "https://img.example.com/2"] } } } } };
    const html = `<meta property="og:title" content="Lot d&#x27;Arasaka &amp; co"><meta property="og:image" content="https://img.example.com/apercu">
      <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`;
    assert.deepEqual(parseListing(html, PAGE), { title: "Lot d'Arasaka & co", photos: ["https://img.example.com/1", "https://img.example.com/2"] });
  });

  it("Vinted : toute la galerie, sans l'avatar du vendeur ni se limiter à la photo d'aperçu", () => {
    const photo = (n: number) => ({ thumbnails: [{ type: "thumb20", url: `https://img.example.com/20x20/${n}` }], url: `https://img.example.com/f800/${n}?s=a`, width: 1200 });
    const plugins = JSON.stringify([
      { data: { photos: [1, 2, 3, 4, 5, 6].map(photo), seller_id: "7" }, pluginName: "gallery" },
      { data: { user_photo: { url: "https://img.example.com/f800/avatar" }, seller_id: "7" } },
    ]);
    const html = `${jsonLd({ "@type": "Product", image: "https://img.example.com/f800/1?s=a" })}<script>self.__next_f.push([1,${JSON.stringify(JSON.stringify(plugins))}])</script>`;
    assert.deepEqual(parseListing(html, PAGE).photos, [1, 2, 3, 4, 5, 6].map((n) => `https://img.example.com/f800/${n}?s=a`));
  });

  it("JSON-LD : images du produit seulement, sous toutes leurs formes", () => {
    const html = [
      jsonLd({ "@type": "Organization", image: "https://img.example.com/logo" }),
      jsonLd({ "@graph": [{ "@type": ["Product"], image: [{ "@type": "ImageObject", contentUrl: "https://img.example.com/a" }, "/b.jpg", { url: "http://img.example.com/c" }] }] }),
    ].join("");
    assert.deepEqual(parseListing(html, PAGE).photos, ["https://img.example.com/a", "https://annonces.example.com/b.jpg", "https://img.example.com/c"]);
  });

  it("autres sites : balises Open Graph, sans doublon, attributs dans n'importe quel ordre", () => {
    const html = `<title>Mon lot</title><meta content='https://img.example.com/1?a=1&amp;b=2' property='og:image'>
      <meta property="og:image" content="https://img.example.com/1?a=1&amp;b=2"><meta property="og:image:width" content="800">`;
    assert.deepEqual(parseListing(html, PAGE), { title: "Mon lot", photos: ["https://img.example.com/1?a=1&b=2"] });
  });

  it("page sans photo, données illisibles ou adresse qui n'est pas du web : rien, sans planter", () => {
    const html = `<script id="__NEXT_DATA__">{oups</script><script type="application/ld+json">{</script><meta property="og:image" content="data:image/png;base64,AA">`;
    assert.deepEqual(parseListing(html, PAGE), { title: "annonces.example.com", photos: [] });
  });

  it("30 photos au plus", () => {
    const html = jsonLd({ "@type": "Product", image: Array.from({ length: 50 }, (_, i) => `https://img.example.com/${i}`) });
    assert.equal(parseListing(html, PAGE).photos.length, 30);
  });
});
