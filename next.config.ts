import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Tests e2e : un dossier de build à part (NEXT_DIST_DIR=.next-e2e) permet de lancer leur serveur
  // pendant que le `next dev` habituel tourne (le verrou de next dev est rangé dans ce dossier).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Version du déploiement, gravée dans le JS : l'app installée la compare à /api/version pour se
  // recharger quand le service worker lui a servi une ancienne version (src/lib/client/app-update.ts).
  env: { NEXT_PUBLIC_APP_VERSION: process.env.VERCEL_GIT_COMMIT_SHA || "dev" },
  // Source maps du navigateur produites seulement pour Sentry (jeton présent) : envoyées puis retirées du build
  // par scripts/sentry-sourcemaps.mjs, jamais servies. Ailleurs (local, e2e), build plus léger sans elles.
  productionBrowserSourceMaps: Boolean(process.env.SENTRY_AUTH_TOKEN),
  // Build des e2e : le typecheck est déjà fait par `npm run verify` (tsc, en parallèle) ; celui de `next build` le refait (~3 min).
  // Non défini (Vercel, build local) : Next vérifie les types.
  typescript: { ignoreBuildErrors: process.env.NEXT_SKIP_BUILD_TYPECHECK === "1" },
  experimental: {
    // Build des e2e (scripts/verify.mjs --e2e) : processus de génération des pages limités, sinon les ~1 400 pages
    // statiques sur tous les cœurs épuisent la mémoire de la machine. Non défini (Vercel) : choix de Next.
    cpus: Number(process.env.NEXT_BUILD_CPUS) || undefined,
    // Mise en page racine sous [locale] : la 404 des URL sans route est rendue à part.
    globalNotFound: true,
    // Pas d'inlineCss : Next recopie alors le CSS deux fois dans le HTML (<style> + flux RSC), 144 → 378 Ko
    // sur l'accueil. Ce HTML plus lourd finit d'arriver après le premier affichage, et son analyse
    // (styles, mise en page) devient du temps de blocage : Lighthouse mobile local, feuilles liées contre CSS
    // en ligne, note 78 → 83, TBT 255 → 131 ms, LCP −390 ms, FCP +110 ms.
    // Navigation instantanée : une page dynamique déjà vue est réaffichée depuis le cache du routeur
    // pendant 30 s (les pages statiques et les liens préchargés en entier : 5 min). Ce cache est vidé à
    // chaque connexion/déconnexion (router.refresh dans CollectionProvider).
    staleTimes: {
      dynamic: 30,
      static: 300,
    },
  },
  async redirects() {
    // Anciennes pages publiques de liste : tout est désormais sur l'accueil (les fiches détail restent),
    // sauf la liste des cartes (/cartes, /en/cards), qui relie toutes les fiches.
    // /tournois/publics, /boutiques et /comment-jouer existent encore pour les comptes connectés et
    // renvoient eux-mêmes les visiteurs vers l'accueil.
    return [
      { source: "/en/tournaments", destination: "/en#tournaments", permanent: true },
      { source: "/en/shops", destination: "/en#shops", permanent: true },
      { source: "/en/how-to-play", destination: "/en", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Cadre de même origine permis : la carte des clics de l'administration affiche les pages du site.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          {
            key: "Content-Security-Policy",
            // Volontairement sans script-src/style-src/img-src : ils casseraient les scripts en ligne de Next,
            // Vercel Analytics/Speed Insights et les tuiles Leaflet. Seules les protections sans effet de bord
            // (clickjacking, <base>, plugins, cibles de formulaire ; OAuth Google/Apple par précaution).
            value:
              "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self' https://accounts.google.com https://appleid.apple.com",
          },
          {
            key: "Permissions-Policy",
            // Géolocalisation pour soi seulement : recherche « autour de moi » de l'annuaire des tournois.
            value: "camera=(), microphone=(), geolocation=(self)",
          },
        ],
      },
      {
        // Images de cartes et icônes (fichiers de public/, servis sinon en max-age=0) : gardées 1 jour
        // puis reprises en arrière-plan pendant 7 jours. Pas d'« immutable » : leurs noms n'ont pas
        // de hash de contenu, une image remplacée doit finir par arriver.
        source: "/:dir(card-images|icons)/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        // Empreintes des cartes et petit réseau (page Évaluation, ≈ 8 Mo) : même règle que les images dont ils viennent.
        source: "/:file(card-fingerprints.bin|card-net.bin|card-net-stamp.bin|card-net-number.bin|card-net-language.bin)",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        // Service worker (mode hors-ligne) : jamais mis en cache HTTP, pour que les mises à jour arrivent.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
