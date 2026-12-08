/**
 * Coordonnées d'une boutique affichées sur la fiche de ses tournois : réseaux lus depuis le JSON,
 * boutique refusée masquée. Travaille sur une COPIE de la base SQLite ; le compte créé (et ses
 * boutiques, en cascade) est supprimé dans afterAll.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";

type Prisma = typeof import("../../src/lib/prisma").prisma;

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

let db: Awaited<ReturnType<typeof openDatabaseCopy>> | null = null;
let prisma: Prisma;
let contact: typeof import("../../src/lib/shops/contact");
let ownerId: string | null = null;

async function createShop(label: string, data: { status?: string; phone?: string; hours?: string; socialsJson?: string }) {
  const shop = await prisma.shop.create({
    data: {
      ownerId: ownerId!,
      slug: `contact-${label}-${stamp}`,
      name: `Boutique ${label} ${stamp}`,
      address: "1 rue du Test",
      city: "Lyon",
      cityKey: "lyon",
      country: "FR",
      lat: 45.76,
      lng: 4.83,
      ...data,
    },
    select: { id: true },
  });
  return shop.id;
}

beforeAll(async () => {
  db = await openDatabaseCopy("cptcg-shop-contact-");
  prisma = db.prisma;
  contact = await import("../../src/lib/shops/contact");
  const user = await prisma.user.create({
    data: { email: `shop.contact.${stamp}@example.com`, passwordHash: "x", displayName: "Contact test" },
    select: { id: true },
  });
  ownerId = user.id;
});

afterAll(async () => {
  try {
    if (prisma && ownerId) await prisma.user.delete({ where: { id: ownerId } });
  } finally {
    await db?.cleanup();
  }
});

describe("findShopContact", () => {
  it("renvoie horaires, téléphone et réseaux valides d'une boutique en attente ou vérifiée", async () => {
    const id = await createShop("ok", {
      phone: "04 00 00 00 00",
      hours: "Mar-Sam 10h-19h",
      socialsJson: JSON.stringify([{ kind: "instagram", url: "https://instagram.com/x" }, { kind: 3 }]),
    });
    const found = await contact.findShopContact(id);
    assert.deepEqual(found, {
      hours: "Mar-Sam 10h-19h",
      phone: "04 00 00 00 00",
      contactEmail: null,
      website: null,
      socials: [{ kind: "instagram", url: "https://instagram.com/x" }],
    });
    assert.equal(contact.hasContact(found!), true);
  });

  it("masque une boutique refusée", async () => {
    const id = await createShop("refusee", { status: "rejected", phone: "0400000000" });
    assert.equal(await contact.findShopContact(id), null);
  });

  it("boutique sans coordonnées : rien à afficher", async () => {
    const found = await contact.findShopContact(await createShop("vide", {}));
    assert.equal(contact.hasContact(found!), false);
  });
});
