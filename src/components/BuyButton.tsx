// Bouton d'achat vers un site marchand (fiche publique, tableau des impressions, fenêtre de carte, deck) :
// jaune plein, icône de panier, ouvert dans un nouvel onglet. Utilisable côté serveur comme côté client.

import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { externalLinkRel } from "@/lib/marketplace-links";

const SIZES = {
  sm: "h-8 gap-1.5 px-2.5 text-xs",
  // Hauteur des barres d'actions (deck, fenêtre de carte).
  md: "h-10 gap-2 px-4 text-sm",
  // Hauteur des actions de la fiche publique.
  lg: "h-11 gap-2 px-4 text-sm",
} as const;

function buyButtonClass(size: keyof typeof SIZES) {
  return `inline-flex shrink-0 items-center justify-center whitespace-nowrap bg-yellow font-semibold text-black transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-background ${SIZES[size]}`;
}

function CartIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M1.5 2h2l1.6 8.2h7.4l1.5-5.7H4.3" strokeLinejoin="round" />
      <circle cx="6.2" cy="13.2" r="1" />
      <circle cx="11.8" cy="13.2" r="1" />
    </svg>
  );
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "className" | "target" | "rel"> & {
  href: string;
  sponsored: boolean;
  size?: keyof typeof SIZES;
  children: ReactNode;
};

/** Lien d'achat ; les attributs de mesure des clics (`data-buy-*`) passent avec le reste des props. */
export function BuyLink({ sponsored, size = "md", children, ...props }: LinkProps) {
  return (
    <a {...props} target="_blank" rel={externalLinkRel(sponsored)} className={buyButtonClass(size)}>
      <CartIcon />
      {children}
    </a>
  );
}

/** Même apparence pour une action qui ouvre le site elle-même (copie de liste puis ouverture). */
export function BuyActionButton({
  size = "md",
  children,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "type"> & { size?: keyof typeof SIZES; children: ReactNode }) {
  return (
    <button {...props} type="button" className={buyButtonClass(size)}>
      <CartIcon />
      {children}
    </button>
  );
}
