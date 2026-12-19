// Liens vers les pages carrefour d'un type (liste des cartes, pages carrefour voisines).

import Link from "next/link";
import type { ReactNode } from "react";
import type { CardLabels } from "@/lib/seo/card-labels";
import { HUB_ROUTES, type CardHub, type HubKind } from "@/lib/seo/card-hubs";
import type { Locale } from "@/i18n/config";
import { localizedPath } from "@/i18n/paths";

/** Libellé affiché d'une page carrefour : la couleur est traduite, le reste est un nom propre. */
export function hubLabel(hub: Pick<CardHub, "kind" | "label">, labels: CardLabels): string {
  return hub.kind === "color" ? (labels.color(hub.label) ?? hub.label) : hub.label;
}

export function hubPath(kind: HubKind, slug: string, locale: Locale): string {
  return localizedPath(HUB_ROUTES[kind], locale, { slug });
}

export const hubLinkClass = "text-cyan underline-offset-2 hover:underline";

/** Lien vers la page carrefour quand elle existe, texte simple sinon. */
export function HubLink({ hub, locale, children }: { hub: CardHub | undefined; locale: Locale; children: ReactNode }) {
  return hub ? (
    <Link href={hubPath(hub.kind, hub.slug, locale)} className={hubLinkClass}>
      {children}
    </Link>
  ) : (
    <>{children}</>
  );
}

export function CardHubLinks({
  locale,
  kind,
  hubs,
  labels,
  title,
  current,
}: {
  locale: Locale;
  kind: HubKind;
  hubs: CardHub[];
  labels: CardLabels;
  title: string;
  /** Page carrefour affichée : marquée, sans lien. */
  current?: string;
}) {
  if (hubs.length === 0) return null;
  return (
    <nav aria-label={title} className="flex flex-col gap-2">
      <h3 className="hud-label">{title}</h3>
      <ul className="flex flex-wrap gap-2 text-sm">
        {hubs.map((hub) => (
          <li key={hub.slug}>
            {hub.slug === current ? (
              <span aria-current="page" className="inline-flex items-center gap-2 border border-cyan px-3 py-1.5 text-foreground">
                {hubLabel(hub, labels)}
                <span className="font-mono text-xs text-cyan">{hub.cards.length}</span>
              </span>
            ) : (
              <Link
                href={hubPath(kind, hub.slug, locale)}
                className="inline-flex items-center gap-2 border border-line px-3 py-1.5 text-muted hover:border-cyan hover:text-foreground"
              >
                {hubLabel(hub, labels)}
                <span className="font-mono text-xs text-cyan">{hub.cards.length}</span>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
