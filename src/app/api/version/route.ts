// Calculée au build : chaque déploiement répond sa propre version, servie par le CDN sans fonction.
export const dynamic = "force-static";

/** Version du déploiement en ligne, comparée par l'app à celle de son JS (src/lib/client/app-update.ts). */
export function GET() {
  return Response.json({ version: process.env.NEXT_PUBLIC_APP_VERSION });
}
