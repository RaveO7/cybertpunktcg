// Coordonnées publiques d'une boutique (horaires, téléphone, e-mail, site, réseaux) : affichées
// sur sa page et sur la fiche de ses tournois publics.

import { prisma } from "@/lib/prisma";

export type ShopSocial = { kind: string; url: string };

export type ShopContact = {
  hours: string | null;
  phone: string | null;
  contactEmail: string | null;
  website: string | null;
  socials: ShopSocial[];
};

type ContactColumns = Omit<ShopContact, "socials"> & { socialsJson: string | null };

const contactSelect = { hours: true, phone: true, contactEmail: true, website: true, socialsJson: true, status: true } as const;

function parseSocials(json: string | null): ShopSocial[] {
  if (!json) return [];
  try {
    const value = JSON.parse(json) as unknown;
    return Array.isArray(value)
      ? value.filter((item): item is ShopSocial => typeof item?.kind === "string" && typeof item?.url === "string")
      : [];
  } catch {
    // JSON écrit par le formulaire du gérant : illisible = aucun réseau affiché.
    return [];
  }
}

export function toContact(shop: ContactColumns): ShopContact {
  return { hours: shop.hours, phone: shop.phone, contactEmail: shop.contactEmail, website: shop.website, socials: parseSocials(shop.socialsJson) };
}

export function hasContact(contact: ShopContact) {
  return Boolean(contact.hours || contact.phone || contact.contactEmail || contact.website || contact.socials.length);
}

/** Coordonnées d'une boutique non refusée, ou null. */
export async function findShopContact(shopId: string): Promise<ShopContact | null> {
  const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: contactSelect });
  if (!shop || shop.status === "rejected") return null;
  return toContact(shop);
}
