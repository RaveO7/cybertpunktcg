import { describe, expect, it } from "vitest";
import { metaReportsFeedPath, renderFeed } from "../../src/lib/meta-decks/report-feed";

describe("fil RSS des rapports méta", () => {
  const xml = renderFeed({
    title: "Rapports du méta",
    description: "Tops & tournois",
    url: "https://site.example.com/fr/decks/meta/rapports",
    feedUrl: "https://site.example.com/rss/meta/fr.xml",
    language: "fr",
    items: [
      { title: "Méta de la semaine 49 — 2026", url: "https://site.example.com/fr/decks/meta/rapports/w49", date: new Date(Date.UTC(2026, 11, 5)), description: "1er : <V> & co" },
      { title: "Méta de la semaine 48 — 2026", url: "https://site.example.com/fr/decks/meta/rapports/w48", date: new Date(Date.UTC(2026, 10, 28)), description: "10 decks" },
    ],
  });

  it("garde l'ordre donné, le plus récent en premier", () => {
    expect(xml.indexOf("semaine 49")).toBeLessThan(xml.indexOf("semaine 48"));
    expect(xml).toContain("<lastBuildDate>Sat, 05 Dec 2026 00:00:00 GMT</lastBuildDate>");
  });

  it("échappe le texte et donne des liens absolus", () => {
    expect(xml).toContain("<description>1er : &lt;V&gt; &amp; co</description>");
    expect(xml).toContain("<description>Tops &amp; tournois</description>");
    expect(xml).toContain('<guid isPermaLink="true">https://site.example.com/fr/decks/meta/rapports/w49</guid>');
    expect(xml).toContain('<atom:link href="https://site.example.com/rss/meta/fr.xml" rel="self"');
  });

  it("un chemin par langue", () => {
    expect(metaReportsFeedPath("de")).toBe("/rss/meta/de.xml");
  });
});
