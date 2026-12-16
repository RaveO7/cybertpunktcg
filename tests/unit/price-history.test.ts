import assert from "node:assert/strict";
import { afterEach, describe, it, vi } from "vitest";
import {
  buildPortfolioHistory,
  buildPrintingHistory,
  extendPortfolioHistory,
  priceTrend,
  shiftUtcDay,
  utcDay,
  utcDayKey,
} from "../../src/lib/price-history";

describe("priceTrend : résumé public de l'historique d'une impression", () => {
  it("évolution sur 30 jours et extrêmes sur 90 jours, comptés depuis le dernier relevé", () => {
    const history = [
      { day: "2026-06-01", amount: 9 }, // hors des 90 jours
      { day: "2026-08-20", amount: 1 },
      { day: "2026-10-20", amount: 4 }, // premier relevé des 30 derniers jours
      { day: "2026-11-10", amount: 6 },
      { day: "2026-11-15", amount: 5 },
    ];
    const trend = priceTrend(history)!;
    assert.deepEqual(trend.points.map((point) => point.day), ["2026-08-20", "2026-10-20", "2026-11-10", "2026-11-15"]);
    assert.deepEqual(trend.reference, { day: "2026-10-20", amount: 4 });
    assert.equal(trend.changePercent, 25);
    assert.deepEqual(trend.low, { day: "2026-08-20", amount: 1 });
    assert.deepEqual(trend.high, { day: "2026-11-10", amount: 6 });
  });

  it("pas d'évolution sans autre relevé dans les 30 jours ; rien sous deux relevés", () => {
    const trend = priceTrend([
      { day: "2026-09-01", amount: 2 },
      { day: "2026-11-15", amount: 3 },
    ])!;
    assert.equal(trend.reference, null);
    assert.equal(trend.changePercent, null);
    assert.equal(priceTrend([{ day: "2026-11-15", amount: 3 }]), null);
  });

  it("écarte les relevés plus de 10 fois au-dessus ou en dessous du dernier prix", () => {
    const trend = priceTrend([
      { day: "2026-11-01", amount: 0.1 },
      { day: "2026-11-10", amount: 3000 },
      { day: "2026-11-21", amount: 100000 },
      { day: "2026-11-29", amount: 3899 },
    ])!;
    assert.deepEqual(trend.points.map((point) => point.amount), [3000, 3899]);
    assert.equal(trend.changePercent, 30);
    assert.equal(trend.high.amount, 3899);
    // Seul relevé plausible : pas de courbe plutôt qu'une chute de −96 % qui n'a pas eu lieu.
    assert.equal(priceTrend([{ day: "2026-11-21", amount: 100000 }, { day: "2026-11-29", amount: 3899 }]), null);
  });
});

describe("extendPortfolioHistory : date et prix d'achat", () => {
  it("compte les exemplaires à partir de leur date d'achat, avec l'investi et le P&L du jour", () => {
    const owned = [
      { printingId: "a", quantity: 2, fromDay: null, cost: 1 },
      { printingId: "b", quantity: 1, fromDay: "2026-03-02", cost: 5 },
      { printingId: "c", quantity: 1, fromDay: "2026-03-02", cost: null },
    ];
    const snapshots = [
      { printingId: "a", day: "2026-03-01", amount: 2 },
      { printingId: "b", day: "2026-03-01", amount: 4 },
      { printingId: "c", day: "2026-03-01", amount: 3 },
      { printingId: "b", day: "2026-03-03", amount: 6 },
    ];
    const { points } = extendPortfolioHistory(owned, new Map(), snapshots);
    assert.deepEqual(points, [
      // b et c pas encore achetés.
      { day: "2026-03-01", marketTotal: 4, pricedCopies: 2, invested: 2, profit: 2 },
      { day: "2026-03-03", marketTotal: 13, pricedCopies: 4, invested: 7, profit: 3 },
    ]);
  });

  it("valueBeforePurchase : valeur sur tout l'historique, investi à 0 et sans P&L avant l'achat", () => {
    const owned = [
      { printingId: "b", quantity: 2, fromDay: "2026-03-02", cost: 5 },
      { printingId: "c", quantity: 1, fromDay: "2026-03-03", cost: null },
    ];
    const snapshots = [
      { printingId: "b", day: "2026-03-01", amount: 4 },
      { printingId: "c", day: "2026-03-01", amount: 3 },
      { printingId: "b", day: "2026-03-02", amount: 6 },
      { printingId: "b", day: "2026-03-03", amount: 7 },
    ];
    const { points } = extendPortfolioHistory(owned, new Map(), snapshots, { valueBeforePurchase: true });
    assert.deepEqual(points, [
      // Rien d'acheté : la valeur, et la ligne « Investi » à 0 comme pour le portefeuille.
      { day: "2026-03-01", marketTotal: 11, pricedCopies: 3, invested: 0, profit: null },
      { day: "2026-03-02", marketTotal: 15, pricedCopies: 3, invested: 10, profit: 2 },
      // c acheté sans prix : compté dans la valeur, pas dans l'investi ni le P&L.
      { day: "2026-03-03", marketTotal: 17, pricedCopies: 3, invested: 10, profit: 4 },
    ]);
    // Sans l'option : la courbe commence à l'achat.
    assert.equal(extendPortfolioHistory(owned, new Map(), snapshots).points[0].day, "2026-03-02");
  });

  it("portefeuille : investi à 0 et sans P&L avant le premier achat avec prix (la ligne couvre toute la courbe)", () => {
    const { points } = extendPortfolioHistory(
      [
        { printingId: "a", quantity: 1, fromDay: null, cost: null },
        { printingId: "b", quantity: 1, fromDay: "2026-03-02", cost: 5 },
      ],
      new Map(),
      [
        { printingId: "a", day: "2026-03-01", amount: 2 },
        { printingId: "b", day: "2026-03-01", amount: 4 },
        { printingId: "a", day: "2026-03-02", amount: 3 },
      ],
    );
    assert.deepEqual(points, [
      { day: "2026-03-01", marketTotal: 2, pricedCopies: 1, invested: 0, profit: null },
      { day: "2026-03-02", marketTotal: 7, pricedCopies: 2, invested: 5, profit: -1 },
    ]);
  });

  it("produit ouvert : valeur jusqu'à la veille de l'ouverture, investi conservé ensuite, cartes obtenues dès l'ouverture", () => {
    const { points } = extendPortfolioHistory(
      [
        // Booster acheté 5 € le 1er mars, ouvert le 10 : détenu jusqu'au 9.
        { printingId: "booster", quantity: 1, fromDay: "2026-03-01", untilDay: "2026-03-09", cost: 5 },
        // Carte obtenue, versée dans la collection sans prix d'achat.
        { printingId: "card", quantity: 1, fromDay: "2026-03-10", cost: null },
      ],
      new Map(),
      [
        { printingId: "booster", day: "2026-03-01", amount: 6 },
        { printingId: "card", day: "2026-03-01", amount: 8 },
        { printingId: "booster", day: "2026-03-09", amount: 7 },
        { printingId: "booster", day: "2026-03-10", amount: 7 },
      ],
    );
    assert.deepEqual(points, [
      { day: "2026-03-01", marketTotal: 6, pricedCopies: 1, invested: 5, profit: 1 },
      { day: "2026-03-09", marketTotal: 7, pricedCopies: 1, invested: 5, profit: 2 },
      // Ouvert : le booster sort de la valeur et du P&L, son coût reste investi ; la carte entre.
      { day: "2026-03-10", marketTotal: 8, pricedCopies: 1, invested: 5, profit: null },
    ]);
  });

  it("sans aucun prix d'achat : ni investi ni P&L dans les points", () => {
    const { points } = extendPortfolioHistory(
      [{ printingId: "a", quantity: 1 }],
      new Map(),
      [{ printingId: "a", day: "2026-03-01", amount: 2 }],
    );
    assert.deepEqual(points, [{ day: "2026-03-01", marketTotal: 2, pricedCopies: 1 }]);
  });
});

describe("utcDay / utcDayKey", () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalTz;
    vi.useRealTimers();
  });

  it("ramène à minuit UTC, quelle que soit l'heure ou le décalage", () => {
    assert.equal(utcDay("2026-03-15").toISOString(), "2026-03-15T00:00:00.000Z");
    assert.equal(utcDay("2026-03-15T23:59:59.999Z").toISOString(), "2026-03-15T00:00:00.000Z");
    // 01:30 à Paris (+02:00) = 23:30 UTC la veille.
    assert.equal(utcDayKey("2026-01-01T01:30:00+02:00"), "2025-12-31");
    assert.equal(utcDayKey("2025-12-31T23:30:00-05:00"), "2026-01-01");
  });

  it("une date « AAAA-MM-JJ » est lue en UTC, pas en heure locale", () => {
    for (const tz of ["Pacific/Kiritimati", "America/Los_Angeles", "Europe/Paris", "UTC"]) {
      process.env.TZ = tz;
      assert.equal(utcDayKey("2026-06-01"), "2026-06-01", tz);
      assert.equal(utcDayKey(new Date("2026-06-01T23:30:00.000Z")), "2026-06-01", tz);
    }
  });

  it("ne modifie pas la Date reçue et renvoie un nouvel objet", () => {
    const input = new Date("2026-05-05T12:34:56.000Z");
    const day = utcDay(input);
    assert.equal(input.toISOString(), "2026-05-05T12:34:56.000Z");
    assert.notEqual(day, input);
  });

  it("par défaut : aujourd'hui en UTC", () => {
    vi.useFakeTimers({ now: new Date("2026-10-08T23:59:00.000Z"), toFake: ["Date"] });
    assert.equal(utcDayKey(), "2026-10-08");
    assert.equal(utcDay().toISOString(), "2026-10-08T00:00:00.000Z");
  });

  it("date illisible → erreur explicite", () => {
    for (const value of ["", "pas une date", "2026-13-01", new Date(Number.NaN)]) {
      assert.throws(() => utcDay(value), /Date de snapshot invalide/);
    }
  });

  // Attendu : une date calendaire impossible est refusée comme les autres dates invalides.
  // Observé : « 2026-02-30 » passe le motif AAAA-MM-JJ et V8 la reporte au 2026-03-02.
  it("une date impossible (30 février) est refusée au lieu d'être reportée en mars", () => {
    assert.throws(() => utcDay("2026-02-30"), /Date de snapshot invalide/);
  });
});

describe("shiftUtcDay", () => {
  it("franchit fins de mois, d'année et années bissextiles", () => {
    const cases: [string, number, string][] = [
      ["2026-01-31", 1, "2026-02-01"],
      ["2026-03-01", -1, "2026-02-28"],
      ["2024-03-01", -1, "2024-02-29"],
      ["2024-02-28", 1, "2024-02-29"],
      ["2025-12-31", 1, "2026-01-01"],
      ["2026-01-01", -1, "2025-12-31"],
      ["2026-01-01", 365, "2027-01-01"],
      ["2024-01-01", 366, "2025-01-01"],
      ["2026-06-15", 0, "2026-06-15"],
      ["2026-06-15", -30, "2026-05-16"],
    ];
    for (const [day, delta, expected] of cases) {
      assert.equal(utcDayKey(shiftUtcDay(day, delta)), expected, `${day} ${delta}`);
    }
  });

  it("insensible aux changements d'heure locaux", () => {
    const original = process.env.TZ;
    try {
      process.env.TZ = "Europe/Paris";
      // Nuit du passage à l'heure d'été (29 mars 2026) et d'hiver (25 octobre 2026).
      assert.equal(utcDayKey(shiftUtcDay("2026-03-28", 1)), "2026-03-29");
      assert.equal(utcDayKey(shiftUtcDay("2026-03-29", 1)), "2026-03-30");
      assert.equal(utcDayKey(shiftUtcDay("2026-10-25", 1)), "2026-10-26");
      assert.equal(shiftUtcDay("2026-10-25", 1).toISOString(), "2026-10-26T00:00:00.000Z");
    } finally {
      process.env.TZ = original;
    }
  });

  it("tronque l'heure avant de décaler et ne modifie pas l'entrée", () => {
    const input = new Date("2026-04-10T22:00:00.000Z");
    assert.equal(shiftUtcDay(input, 1).toISOString(), "2026-04-11T00:00:00.000Z");
    assert.equal(input.toISOString(), "2026-04-10T22:00:00.000Z");
  });
});

describe("extendPortfolioHistory / buildPortfolioHistory (cas limites)", () => {
  it("aucune carte possédée : aucun point, prix de départ recopiés (pas partagés)", () => {
    const start = new Map([["a", 3]]);
    const result = extendPortfolioHistory([{ printingId: "a", quantity: 0 }], start, [{ printingId: "a", day: "2026-01-01", amount: 5 }]);
    assert.deepEqual(result.points, []);
    assert.deepEqual([...result.lastPrice], [["a", 3]]);
    assert.notEqual(result.lastPrice, start);
    assert.deepEqual(buildPortfolioHistory([], []), []);
  });

  it("additionne les lignes d'une même carte (plusieurs états) et ignore les quantités négatives", () => {
    const points = buildPortfolioHistory(
      [
        { printingId: "a", quantity: 2 },
        { printingId: "a", quantity: 1 },
        { printingId: "b", quantity: -4 },
      ],
      [
        { printingId: "a", day: "2026-01-01", amount: 2 },
        { printingId: "b", day: "2026-01-01", amount: 100 },
      ],
    );
    assert.deepEqual(points, [{ day: "2026-01-01", marketTotal: 6, pricedCopies: 3 }]);
  });

  it("prix nul, négatif ou non fini : ignoré, le dernier prix valide est conservé", () => {
    const points = buildPortfolioHistory(
      [{ printingId: "a", quantity: 1 }],
      [
        { printingId: "a", day: "2026-01-01", amount: 4 },
        { printingId: "a", day: "2026-01-02", amount: 0 },
        { printingId: "a", day: "2026-01-03", amount: Number.NaN },
        { printingId: "a", day: "2026-01-04", amount: -1 },
        { printingId: "a", day: "2026-01-05", amount: Infinity },
        { printingId: "a", day: "2026-01-06", amount: 5 },
      ],
    );
    assert.deepEqual(points, [
      { day: "2026-01-01", marketTotal: 4, pricedCopies: 1 },
      { day: "2026-01-06", marketTotal: 5, pricedCopies: 1 },
    ]);
  });

  it("snapshots non triés : la courbe est chronologique ; doublon du même jour : le dernier gagne", () => {
    const points = buildPortfolioHistory(
      [{ printingId: "a", quantity: 1 }],
      [
        { printingId: "a", day: "2026-01-03", amount: 3 },
        { printingId: "a", day: "2026-01-01", amount: 1 },
        { printingId: "a", day: "2026-01-01", amount: 1.5 },
      ],
    );
    assert.deepEqual(points.map((p) => [p.day, p.marketTotal]), [
      ["2026-01-01", 1.5],
      ["2026-01-03", 3],
    ]);
  });

  it("les copies sans aucun prix ne comptent pas, le total est arrondi au centime", () => {
    const points = buildPortfolioHistory(
      [
        { printingId: "a", quantity: 3 },
        { printingId: "b", quantity: 2 },
      ],
      [
        { printingId: "a", day: "2026-01-01", amount: 0.1 },
        { printingId: "b", day: "2026-01-02", amount: 0.2 },
      ],
    );
    assert.deepEqual(points, [
      { day: "2026-01-01", marketTotal: 0.3, pricedCopies: 3 },
      { day: "2026-01-02", marketTotal: 0.7, pricedCopies: 5 },
    ]);
  });

  it("un prix de départ suffit à valoriser une carte sans nouveau snapshot", () => {
    const { points, lastPrice } = extendPortfolioHistory(
      [
        { printingId: "a", quantity: 1 },
        { printingId: "b", quantity: 1 },
      ],
      new Map([["a", 10]]),
      [{ printingId: "b", day: "2026-02-01", amount: 1 }],
    );
    assert.deepEqual(points, [{ day: "2026-02-01", marketTotal: 11, pricedCopies: 2 }]);
    assert.deepEqual(Object.fromEntries(lastPrice), { a: 10, b: 1 });
  });
});

describe("buildPrintingHistory (cas limites)", () => {
  it("ignore les prix invalides, dédoublonne par jour (dernier gagne), trie et arrondit", () => {
    assert.deepEqual(
      buildPrintingHistory([
        { printingId: "a", day: "2026-01-03", amount: 1.005 + 2 },
        { printingId: "a", day: "2026-01-01", amount: 0 },
        { printingId: "a", day: "2026-01-02", amount: 2.5 },
        { printingId: "a", day: "2026-01-02", amount: 2.75 },
        { printingId: "a", day: "2026-01-04", amount: Number.NaN },
        { printingId: "a", day: "2025-12-31", amount: 0.333333 },
      ]),
      [
        { day: "2025-12-31", amount: 0.33 },
        { day: "2026-01-02", amount: 2.75 },
        { day: "2026-01-03", amount: 3.01 },
      ],
    );
    assert.deepEqual(buildPrintingHistory([]), []);
  });
});
