// Photos d'une page d'annonce. Lecture du site quand on le connaît (toutes les photos, en grand), sinon des
// données que les pages publient pour les aperçus de liens : JSON-LD (schema.org) et balises Open Graph.
import { z } from "zod";
import { decodeEntities } from "@/lib/html-entities";

/** Au-delà, une page n'est plus une annonce, et l'analyse dans le navigateur durerait plusieurs minutes. */
const MAX_PHOTOS = 30;

export type ListingPage = { title: string; photos: string[] };

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // Bloc mal formé par le site : comme s'il n'y était pas, les autres sources suffisent.
    return null;
  }
}

/** Attributs `property`/`name` → contenus des balises <meta>, dans l'ordre de la page. */
function metaContents(html: string, name: string): string[] {
  return [...html.matchAll(/<meta\s[^>]*>/gi)].flatMap(([tag]) => {
    const attributes = new Map([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, key, a, b]) => [key.toLowerCase(), a ?? b]));
    const content = attributes.get("content");
    return content && (attributes.get("property") ?? attributes.get("name"))?.toLowerCase() === name ? [decodeEntities(content)] : [];
  });
}

const leboncoinSchema = z.object({
  props: z.object({
    pageProps: z.object({
      ad: z.object({ images: z.object({ urls_large: z.array(z.string()).optional(), urls: z.array(z.string()).optional() }) }),
    }),
  }),
});

function leboncoinPhotos(html: string): string[] {
  const data = /<script[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i.exec(html);
  const parsed = leboncoinSchema.safeParse(data && parseJson(data[1]));
  if (!parsed.success) return [];
  const { urls_large: large = [], urls = [] } = parsed.data.props.pageProps.ad.images;
  return large.length > 0 ? large : urls;
}

const vintedSchema = z.array(z.object({ url: z.string() })).min(1);

/**
 * Vinted : la galerie affichée s'arrête à 5 photos et les données d'aperçu à une ; la liste complète est dans les
 * données de la page, du JSON mis en texte plusieurs fois (guillemets précédés de barres obliques inverses).
 */
function vintedPhotos(html: string): string[] {
  for (const [, json] of html.replace(/\\+"/g, '"').matchAll(/"photos":(\[\{.*?\}\]),"seller_id"/g)) {
    const photos = vintedSchema.safeParse(parseJson(json));
    if (photos.success) return photos.data.map(({ url }) => url);
  }
  return [];
}

const imageSchema = z.union([z.string(), z.object({ contentUrl: z.string() }), z.object({ url: z.string() })]);
const productSchema = z.object({ "@type": z.union([z.string(), z.array(z.string())]), image: z.union([imageSchema, z.array(imageSchema)]) });
const graphSchema = z.object({ "@graph": z.array(z.unknown()) });

/** Photos du produit vendu ; le logo du site ou les fils d'Ariane ont un autre type. */
function jsonLdPhotos(html: string): string[] {
  const blocks = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map(([, json]) => parseJson(json));
  const nodes = blocks.flat().flatMap((node) => {
    const graph = graphSchema.safeParse(node);
    return graph.success ? graph.data["@graph"] : [node];
  });
  for (const node of nodes) {
    const product = productSchema.safeParse(node);
    if (!product.success || ![product.data["@type"]].flat().includes("Product")) continue;
    return [product.data.image].flat().map((image) => (typeof image === "string" ? image : "contentUrl" in image ? image.contentUrl : image.url));
  }
  return [];
}

function absoluteHttps(address: string, page: URL): string[] {
  if (!URL.canParse(address, page.href)) return [];
  const url = new URL(address, page);
  if (url.protocol === "http:") url.protocol = "https:";
  return url.protocol === "https:" ? [url.href] : [];
}

export function parseListing(html: string, page: URL): ListingPage {
  const title = metaContents(html, "og:title")[0] || decodeEntities(/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? "") || page.hostname;
  // Une seule source, la plus complète : la même photo a une autre adresse (autre taille) dans chacune.
  const sources = [leboncoinPhotos(html), vintedPhotos(html), jsonLdPhotos(html), metaContents(html, "og:image")];
  const best = sources.reduce((most, source) => (source.length > most.length ? source : most));
  const photos = new Set(best.flatMap((address) => absoluteHttps(address, page)));
  return { title: title.slice(0, 80), photos: [...photos].slice(0, MAX_PHOTOS) };
}
