import { describe, expect, it } from "vitest";
import { convert, priceIn, rateOn, type ExchangeRateDTO } from "@/lib/pricing/convert";
import { currencyForCountry, resolveDisplayCurrency } from "@/lib/pricing/currency";
import { snapshotRowsIn } from "@/lib/pricing/history";

const rates: ExchangeRateDTO[] = [
  { day: "2026-12-10", usd: 1.05, gbp: 0.84 },
  { day: "2026-12-11", usd: 1.1, gbp: 0.85 },
  { day: "2026-12-14", usd: 1.2, gbp: 0.86 },
];

describe("currencyForCountry", () => {
  it("donne l'€ en Europe, la £ au Royaume-Uni, le $ ailleurs et l'€ si le pays est inconnu", () => {
    expect(currencyForCountry("FR")).toBe("EUR");
    expect(currencyForCountry("CH")).toBe("EUR");
    expect(currencyForCountry("GB")).toBe("GBP");
    expect(currencyForCountry("US")).toBe("USD");
    expect(currencyForCountry("JP")).toBe("USD");
    expect(currencyForCountry(null)).toBe("EUR");
  });
});

describe("resolveDisplayCurrency", () => {
  it("le compte passe avant le navigateur, qui passe avant le pays", () => {
    expect(resolveDisplayCurrency({ accountChoice: "GBP", storedChoice: "USD", country: "FR" })).toBe("GBP");
    expect(resolveDisplayCurrency({ accountChoice: null, storedChoice: "USD", country: "FR" })).toBe("USD");
    expect(resolveDisplayCurrency({ accountChoice: null, storedChoice: "auto", country: "US" })).toBe("USD");
    expect(resolveDisplayCurrency({ accountChoice: null, storedChoice: "auto", country: "DE" })).toBe("EUR");
  });
});

describe("rateOn", () => {
  it("prend le taux du dernier jour coté pour un week-end", () => {
    expect(rateOn(rates, "2026-12-12", "USD")).toBe(1.1);
    expect(rateOn(rates, "2026-12-13", "GBP")).toBe(0.85);
    expect(rateOn(rates, "2026-12-14", "USD")).toBe(1.2);
  });

  it("prend le plus ancien taux avant le début de l'historique et vaut 1 pour l'€", () => {
    expect(rateOn(rates, "2025-06-01", "USD")).toBe(1.05);
    expect(rateOn([], "2026-12-12", "EUR")).toBe(1);
    expect(rateOn([], "2026-12-12", "USD")).toBeNull();
  });
});

describe("convert", () => {
  it("passe par l'€ entre deux devises", () => {
    expect(convert(11, "USD", "EUR", rates, "2026-12-11")).toBeCloseTo(10);
    expect(convert(11, "USD", "GBP", rates, "2026-12-11")).toBeCloseTo(8.5);
    expect(convert(5, "GBP", "GBP", [], "2026-12-11")).toBe(5);
    expect(convert(5, "EUR", "USD", [], "2026-12-11")).toBeNull();
  });
});

describe("priceIn", () => {
  const day = "2026-12-11";

  it("prend la source de la monnaie quand elle a un prix", () => {
    expect(priceIn("EUR", { cardmarketEur: 10, tcgplayerUsd: 15 }, rates, day)).toEqual({ amount: 10, currency: "EUR", converted: false });
    expect(priceIn("USD", { cardmarketEur: 10, tcgplayerUsd: 15 }, rates, day)).toEqual({ amount: 15, currency: "USD", converted: false });
  });

  it("convertit l'autre source quand celle de la monnaie n'a pas de prix", () => {
    const usd = priceIn("USD", { cardmarketEur: 10, tcgplayerUsd: null }, rates, day);
    expect(usd).toMatchObject({ currency: "USD", converted: true });
    expect(usd?.amount).toBeCloseTo(11);
    expect(priceIn("EUR", { cardmarketEur: null, tcgplayerUsd: 11 }, rates, day)?.amount).toBeCloseTo(10);
  });

  it("donne la £ depuis Cardmarket converti, sinon TCGplayer converti", () => {
    expect(priceIn("GBP", { cardmarketEur: 10, tcgplayerUsd: 15 }, rates, day)).toMatchObject({ amount: 8.5, converted: true });
    expect(priceIn("GBP", { cardmarketEur: null, tcgplayerUsd: 11 }, rates, day)?.amount).toBeCloseTo(8.5);
  });

  it("reste vide sans aucun prix", () => {
    expect(priceIn("USD", { cardmarketEur: null, tcgplayerUsd: null }, rates, day)).toBeNull();
  });
});

describe("snapshotRowsIn", () => {
  const row = (day: string, amount: number) => ({ printingId: "p", day, amount });
  const cardmarket = [row("2026-12-10", 10), row("2026-12-14", 12)];

  it("convertit Cardmarket au taux de son jour avant le premier relevé TCGplayer, puis garde TCGplayer", () => {
    expect(snapshotRowsIn("USD", cardmarket, [row("2026-12-14", 15)], rates)).toEqual([row("2026-12-10", 10.5), row("2026-12-14", 15)]);
  });

  it("garde Cardmarket en € et n'utilise TCGplayer que pour une carte sans relevé Cardmarket", () => {
    const other = { printingId: "q", day: "2026-12-11", amount: 11 };
    expect(snapshotRowsIn("EUR", cardmarket, [row("2026-12-11", 99), other], rates)).toEqual([
      row("2026-12-10", 10),
      { printingId: "q", day: "2026-12-11", amount: 10 },
      row("2026-12-14", 12),
    ]);
  });

  it("convertit Cardmarket en £ au taux de chaque jour", () => {
    expect(snapshotRowsIn("GBP", cardmarket, [], rates)).toEqual([row("2026-12-10", 8.4), row("2026-12-14", 10.32)]);
  });
});
