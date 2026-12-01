import type { MetadataRoute } from "next";
import { absoluteUrl, isProductionDeployment } from "@/lib/seo/site";

/** robots.txt : production explorable (hors API, administration « /fr/admin »… et connexion), tout autre déploiement fermé. */
export function buildRobots(env: Record<string, string | undefined> = process.env): MetadataRoute.Robots {
  if (!isProductionDeployment(env)) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    // Les logos de boutique (servis par l'API) restent lisibles : ils illustrent les fiches et leurs données structurées.
    // Connexion fermée : chaque fiche y renvoie avec son ?next=, et Google explorait ces centaines de variantes
    // (noindex, liens nofollow ignorés) au lieu des fiches elles-mêmes.
    rules: { userAgent: "*", allow: ["/", "/api/shops/*/logo"], disallow: ["/api/", "/*/admin", "/*/connexion"] },
    sitemap: absoluteUrl("/sitemap.xml", env),
  };
}
