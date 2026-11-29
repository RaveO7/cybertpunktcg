// Grilles de cartes des pages publiques, une section par type (liste des cartes, pages carrefour).

import { getTranslations } from "next-intl/server";
import { CatalogCardTile, type TileCard } from "@/components/public-site/CatalogCardTile";
import { CatalogGrid } from "@/components/public-site/CatalogGrid";
import { CARD_TYPES, type CardLabels } from "@/lib/seo/card-labels";
import type { PublicCard } from "@/lib/seo/public-catalog";
import type { Locale } from "@/i18n/config";
import { localizedPath } from "@/i18n/paths";

/** Tuiles complètes au rendu (début de la première section) ; les autres reçoivent leur image en approchant de l'écran. */
const FULL_TILES = 20;

// Largeur affichée des images (attribut sizes) : conteneur max-w-5xl (1024 px) en px-4, gap-3 (12 px).
/** Grille du catalogue : 3 colonnes, 4 dès sm, 6 dès md. */
const CATALOG_GRID_SIZES =
  "(min-width: 1024px) 155px, (min-width: 768px) calc((100vw - 92px) / 6), (min-width: 640px) calc((100vw - 68px) / 4), calc((100vw - 56px) / 3)";

/** Données de tuile d'une carte : le strict nécessaire, sérialisé vers la grille client. */
export function tileCard(card: PublicCard, locale: Locale, alt: string): TileCard {
  return { slug: card.slug, name: card.name, href: localizedPath("card", locale, { slug: card.slug }), alt, image: card.image, thumb: card.thumb };
}

/** Ancre d'une section de type (« legendes », « units ») : nom au pluriel, sans accents. */
export function sectionId(label: string) {
  return label
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export type TypeGroup = { label: string; cards: PublicCard[] };

/** Cartes rangées par type (ordre des sections du catalogue), types inconnus à la fin ; groupes vides retirés. */
export function typeGroups(cards: PublicCard[], labels: CardLabels, otherLabel: string): TypeGroup[] {
  const known = new Set<string>(CARD_TYPES);
  return [
    ...CARD_TYPES.map((type) => ({ label: labels.typePlural(type), cards: cards.filter((card) => card.cardType === type) })),
    { label: otherLabel, cards: cards.filter((card) => !card.cardType || !known.has(card.cardType)) },
  ].filter((group) => group.cards.length > 0);
}

/** Une section titrée par type, chacune avec sa grille de tuiles. */
export async function CardTypeSections({ locale, groups }: { locale: Locale; groups: TypeGroup[] }) {
  const tCard = await getTranslations({ locale, namespace: "card" });
  return (
    <>
      {groups.map((group, groupIndex) => (
        <section key={group.label} id={sectionId(group.label)} className="flex scroll-mt-4 flex-col gap-3">
          <h2 className="font-display text-lg uppercase tracking-wide text-yellow">
            {group.label} <span className="font-mono text-sm text-muted">({group.cards.length})</span>
          </h2>
          <CatalogGrid sizes={CATALOG_GRID_SIZES}>
            {group.cards.map((card, index) => (
              <CatalogCardTile
                key={card.slug}
                card={tileCard(card, locale, tCard("imageAlt", { name: card.name }))}
                sizes={CATALOG_GRID_SIZES}
                eager={groupIndex === 0 && index < 6}
                light={groupIndex > 0 || index >= FULL_TILES}
              />
            ))}
          </CatalogGrid>
        </section>
      ))}
    </>
  );
}
