// Fil RSS 2.0 des rapports méta (cf. specs/decks/meta-reports), un par langue : /rss/meta/<langue>.xml.

import type { Locale } from "@/i18n/config";

/** Rapports annoncés par le fil. */
export const FEED_SIZE = 20;

/** Chemin du fil d'une langue (servi hors du proxy des langues : chemin avec extension). */
export function metaReportsFeedPath(locale: Locale): string {
  return `/rss/meta/${locale}.xml`;
}

export type FeedItem = { title: string; url: string; date: Date; description: string };

export type Feed = { title: string; description: string; url: string; feedUrl: string; language: string; items: FeedItem[] };

const escapeXml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** Document RSS 2.0 ; les éléments gardent l'ordre donné (le plus récent en premier). */
export function renderFeed(feed: Feed): string {
  const items = feed.items.map(
    (item) =>
      `<item><title>${escapeXml(item.title)}</title><link>${escapeXml(item.url)}</link><guid isPermaLink="true">${escapeXml(item.url)}</guid>` +
      `<pubDate>${item.date.toUTCString()}</pubDate><description>${escapeXml(item.description)}</description></item>`,
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>',
    `<title>${escapeXml(feed.title)}</title><link>${escapeXml(feed.url)}</link><description>${escapeXml(feed.description)}</description>`,
    `<language>${feed.language}</language><atom:link href="${escapeXml(feed.feedUrl)}" rel="self" type="application/rss+xml"/>`,
    ...(feed.items[0] ? [`<lastBuildDate>${feed.items[0].date.toUTCString()}</lastBuildDate>`] : []),
    ...items,
    "</channel></rss>",
  ].join("\n");
}
