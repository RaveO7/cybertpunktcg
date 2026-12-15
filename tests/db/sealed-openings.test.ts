/**
 * Ouverture des produits scellés : retrait d'un exemplaire, contenu, ajout des cartes à la collection,
 * correction, annulation, refus (lot, carte, dates, contenu scellé), concurrence et accès d'un autre compte.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { GET as listRoute, POST as openRoute } from "../../src/app/api/sealed-openings/route";
import { DELETE as cancelRoute, PATCH as updateRoute } from "../../src/app/api/sealed-openings/[id]/route";
import { SESSION_COOKIE, createSession, registerAccount } from "../../src/lib/auth";
import { sealedOpeningMutationSchema, sealedOpeningsSchema } from "../../src/lib/api-responses";
import { prisma } from "../../src/lib/prisma";

const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const createdUserIds: string[] = [];

let userId: string;
let token: string;
let otherToken: string;
let booster: string;
let lot: string;
let card1: string;
let card2: string;
let nmId: string;

async function makeAccount(label: string) {
  const user = await registerAccount({
    email: `ouverture.${label}.${stamp}@example.com`,
    password: "motdepasse-robuste",
    displayName: `Ouverture ${label}`,
  });
  createdUserIds.push(user.id);
  return { id: user.id, token: (await createSession(user.id)).token };
}

function request(path: string, init: RequestInit = {}, session: string | null = token) {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("content-type", "application/json");
  if (session) headers.set("cookie", `${SESSION_COOKIE}=${encodeURIComponent(session)}`);
  return new Request(`http://127.0.0.1${path}`, { ...init, headers });
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

function open(body: unknown, session: string | null = token) {
  return openRoute(request("/api/sealed-openings", { method: "POST", body: JSON.stringify(body) }, session));
}

async function openOk(body: unknown) {
  const response = await open(body);
  assert.equal(response.status, 200, await response.clone().text());
  return sealedOpeningMutationSchema.parse(await response.json());
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function daysAgo(days: number) {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

async function addLine(printingId: string, quantity: number, extra: { purchasePrice?: string; purchasedAt?: string } = {}) {
  return prisma.collectionItem.create({
    data: {
      userId,
      printingId,
      conditionId: nmId,
      quantity,
      purchasePrice: extra.purchasePrice ?? null,
      purchaseCurrency: extra.purchasePrice ? "EUR" : null,
      purchasedAt: extra.purchasedAt ? new Date(`${extra.purchasedAt}T00:00:00.000Z`) : null,
    },
  });
}

async function quantityOf(printingId: string) {
  const rows = await prisma.collectionItem.findMany({ where: { userId, printingId }, select: { quantity: true } });
  return rows.reduce((sum, row) => sum + row.quantity, 0);
}

async function reset() {
  await prisma.collectionItem.deleteMany({ where: { userId } });
  await prisma.sealedOpening.deleteMany({ where: { userId } });
}

beforeAll(async () => {
  const account = await makeAccount("principal");
  userId = account.id;
  token = account.token;
  otherToken = (await makeAccount("autre")).token;
  booster = (await prisma.printing.findFirstOrThrow({ where: { card: { cardType: "Sealed" }, language: "en", isActive: true } })).id;
  lot = (await prisma.printing.findFirstOrThrow({ where: { card: { cardType: "Lot" }, isActive: true } })).id;
  const cards = await prisma.printing.findMany({
    where: { isActive: true, set: { code: { not: { startsWith: "sealed-" } } } },
    take: 2,
    orderBy: { id: "asc" },
  });
  [card1, card2] = cards.map((printing) => printing.id);
  nmId = (await prisma.condition.findUniqueOrThrow({ where: { code: "NM" } })).id;
});

afterAll(async () => {
  if (createdUserIds.length) await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
});

describe("ouvrir un produit scellé", () => {
  it("retire un exemplaire, garde le coût et verse les cartes datées du jour d'ouverture", async () => {
    await reset();
    const line = await addLine(booster, 2, { purchasePrice: "5", purchasedAt: daysAgo(10) });
    const result = await openOk({
      collectionItemId: line.id,
      openedAt: daysAgo(2),
      contents: [
        { printingId: card1, conditionCode: "NM", quantity: 2 },
        { printingId: card2, conditionCode: "NM", quantity: 1 },
      ],
      addToCollection: true,
    });
    assert.equal(await quantityOf(booster), 1);
    assert.equal(result.opening?.unitCost, "5");
    assert.equal(result.opening?.costCurrency, "EUR");
    assert.equal(result.opening?.purchasedAt, daysAgo(10));
    assert.equal(result.opening?.openedAt, daysAgo(2));
    assert.equal(result.opening?.cards.length, 2);
    assert.equal(await quantityOf(card1), 2);
    assert.equal(await quantityOf(card2), 1);
    const pulled = await prisma.collectionItem.findFirstOrThrow({ where: { userId, printingId: card1 } });
    assert.equal(pulled.purchasedAt?.toISOString().slice(0, 10), daysAgo(2));
    assert.equal(pulled.purchasePrice, null);
    assert.ok(result.items.some((item) => item.id === line.id && item.quantity === 1), "ligne du produit renvoyée à jour");
  });

  it("supprime la ligne au dernier exemplaire ; date du jour par défaut ; contenu vide accepté", async () => {
    await reset();
    const line = await addLine(booster, 1);
    const result = await openOk({ collectionItemId: line.id, addToCollection: true });
    assert.deepEqual(result.deletedIds, [line.id]);
    assert.equal(await quantityOf(booster), 0);
    assert.equal(result.opening?.openedAt, today());
    assert.deepEqual(result.opening?.cards, []);
  });

  it("option décochée : la collection de cartes ne bouge pas", async () => {
    await reset();
    const line = await addLine(booster, 1);
    await openOk({
      collectionItemId: line.id,
      contents: [{ printingId: card1, conditionCode: "NM", quantity: 3 }],
      addToCollection: false,
    });
    assert.equal(await quantityOf(card1), 0);
  });

  it("refuse un lot, une carte, une date future, une date avant l'achat et un contenu scellé", async () => {
    await reset();
    const lotLine = await addLine(lot, 1);
    const cardLine = await addLine(card1, 1);
    const boosterLine = await addLine(booster, 1, { purchasedAt: daysAgo(3) });
    for (const body of [
      { collectionItemId: lotLine.id, addToCollection: true },
      { collectionItemId: cardLine.id, addToCollection: true },
      { collectionItemId: boosterLine.id, openedAt: daysAgo(-5), addToCollection: true },
      { collectionItemId: boosterLine.id, openedAt: daysAgo(4), addToCollection: true },
      { collectionItemId: boosterLine.id, contents: [{ printingId: lot, conditionCode: "NM", quantity: 1 }], addToCollection: true },
      { collectionItemId: boosterLine.id, contents: [{ printingId: card1, conditionCode: "NM", quantity: 0 }], addToCollection: true },
      { collectionItemId: boosterLine.id },
    ]) {
      const response = await open(body);
      assert.equal(response.status, 400, `accepté : ${JSON.stringify(body)}`);
    }
    assert.equal(await quantityOf(booster), 1, "rien n'a été retiré");
    assert.equal(await prisma.sealedOpening.count({ where: { userId } }), 0);
  });

  it("deux ouvertures simultanées du dernier exemplaire : une seule réussit", async () => {
    await reset();
    const line = await addLine(booster, 1);
    const responses = await Promise.all([
      open({ collectionItemId: line.id, addToCollection: true }),
      open({ collectionItemId: line.id, addToCollection: true }),
    ]);
    const statuses = responses.map((response) => response.status).sort();
    assert.equal(statuses[0], 200);
    assert.ok([404, 409].includes(statuses[1]), `statut ${statuses[1]}`);
    assert.equal(await prisma.sealedOpening.count({ where: { userId } }), 1);
  });

  it("refuse sans session", async () => {
    const response = await open({ collectionItemId: "x", addToCollection: true }, null);
    assert.equal(response.status, 401);
  });
});

describe("corriger, lister et annuler une ouverture", () => {
  it("contenu complété : seules les cartes ajoutées vont dans la collection", async () => {
    await reset();
    const line = await addLine(booster, 1);
    const first = await openOk({
      collectionItemId: line.id,
      contents: [{ printingId: card1, conditionCode: "NM", quantity: 1 }],
      addToCollection: true,
    });
    const id = first.opening?.id ?? "";
    const response = await updateRoute(
      request(`/api/sealed-openings/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          contents: [
            { printingId: card1, conditionCode: "NM", quantity: 2 },
            { printingId: card2, conditionCode: "NM", quantity: 1 },
          ],
          addToCollection: true,
        }),
      }),
      params(id),
    );
    assert.equal(response.status, 200);
    const updated = sealedOpeningMutationSchema.parse(await response.json());
    assert.equal(updated.opening?.cards.length, 2);
    assert.equal(await quantityOf(card1), 2, "1 déjà versée + 1 ajoutée");
    assert.equal(await quantityOf(card2), 1);
  });

  it("journal : le plus récent d'abord", async () => {
    await reset();
    const line = await addLine(booster, 2);
    await openOk({ collectionItemId: line.id, openedAt: daysAgo(5), addToCollection: true });
    await openOk({ collectionItemId: line.id, openedAt: daysAgo(1), addToCollection: true });
    const response = await listRoute(request("/api/sealed-openings"));
    const { openings } = sealedOpeningsSchema.parse(await response.json());
    assert.deepEqual(openings.map((opening) => opening.openedAt), [daysAgo(1), daysAgo(5)]);
  });

  it("annulation : le produit revient avec son prix et sa date, les cartes restent", async () => {
    await reset();
    const line = await addLine(booster, 1, { purchasePrice: "5", purchasedAt: daysAgo(10) });
    const opened = await openOk({
      collectionItemId: line.id,
      contents: [{ printingId: card1, conditionCode: "NM", quantity: 1 }],
      addToCollection: true,
    });
    const id = opened.opening?.id ?? "";
    const response = await cancelRoute(request(`/api/sealed-openings/${id}`, { method: "DELETE" }), params(id));
    assert.equal(response.status, 200);
    const back = await prisma.collectionItem.findFirstOrThrow({ where: { userId, printingId: booster } });
    assert.equal(back.quantity, 1);
    assert.equal(back.purchasePrice?.toString(), "5");
    assert.equal(back.purchasedAt?.toISOString().slice(0, 10), daysAgo(10));
    assert.equal(await quantityOf(card1), 1);
    assert.equal(await prisma.sealedOpening.count({ where: { userId } }), 0);
  });

  it("un autre compte ne peut ni corriger, ni annuler, ni ouvrir les produits du compte", async () => {
    await reset();
    const line = await addLine(booster, 2);
    const opened = await openOk({ collectionItemId: line.id, addToCollection: true });
    const id = opened.opening?.id ?? "";
    const cancel = await cancelRoute(request(`/api/sealed-openings/${id}`, { method: "DELETE" }, otherToken), params(id));
    assert.equal(cancel.status, 404);
    const update = await updateRoute(
      request(`/api/sealed-openings/${id}`, { method: "PATCH", body: JSON.stringify({ openedAt: daysAgo(1), addToCollection: false }) }, otherToken),
      params(id),
    );
    assert.equal(update.status, 404);
    const stolen = await open({ collectionItemId: line.id, addToCollection: true }, otherToken);
    assert.equal(stolen.status, 404);
    const otherList = sealedOpeningsSchema.parse(await (await listRoute(request("/api/sealed-openings", {}, otherToken))).json());
    assert.equal(otherList.openings.length, 0);
    assert.equal(await prisma.sealedOpening.count({ where: { userId } }), 1);
    assert.equal(await quantityOf(booster), 1);
  });
});
