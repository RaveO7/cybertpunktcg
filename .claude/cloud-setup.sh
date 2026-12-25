#!/usr/bin/env bash
# Installation d'un environnement Claude Code « cloud » (claude.ai/code) pour cybertpunktcg.
#
# But : qu'une VM neuve puisse lancer `npm run check` (typecheck + lint + tests unitaires et base)
# SANS JAMAIS toucher la base de production. On reproduit exactement l'étape « base neuve » de la CI
# (.github/workflows/ci.yml) : base SQLite jetable + seed des fixtures, aucun accès à Postgres/Supabase.
#
# À renseigner comme commande d'installation de l'environnement cloud (voir docs/sessions-cloud.md) :
#   bash .claude/cloud-setup.sh
set -euo pipefail

# Base SQLite jetable, relative à prisma/ (comme la CI). Surchargée par la variable de l'environnement
# cloud si elle est définie, mais ce doit TOUJOURS rester une URL « file:… » (jamais l'URL Postgres de prod).
export DATABASE_URL="${DATABASE_URL:-file:./ci.db}"
case "$DATABASE_URL" in
  file:*) ;;
  *) echo "cloud-setup : DATABASE_URL doit être une base SQLite (file:…), pas « $DATABASE_URL »." >&2; exit 1 ;;
esac

npm ci

# Client Prisma + base SQLite neuve, peuplée comme la CI.
node scripts/prisma.mjs generate
node scripts/prisma.mjs db push --skip-generate
npm run db:seed
npm run test:ci:seed
# L'instantané du catalogue ne contient pas les prix que l'import calcule (tirages FR) : même réimport
# hors ligne que la CI, avec le guide des fixtures (aucun réseau).
npx tsx scripts/import-prices.ts --offline --force \
  --products tests/fixtures/cardmarket/products_singles_23.json \
  --prices tests/fixtures/cardmarket/price_guide_23.json

# Types générés par Next (PageProps, RouteContext, next-env.d.ts) : jamais commités, requis au typecheck.
npx next typegen

echo "Environnement cloud prêt. Vérification : npm run check"
