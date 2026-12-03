import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { formatOfficialFee } from "@/components/public/format";

// Même texte côté serveur et navigateur : décimales fixées par le montant, pas par les données de la devise.
describe("formatOfficialFee", () => {
  it("montant entier sans décimales, quelle que soit la devise", () => {
    assert.match(formatOfficialFee(10, "RSD", "fr"), /^10\s?RSD$/u);
    assert.match(formatOfficialFee(15, "EUR", "fr"), /^15\s?€$/u);
  });

  it("montant avec centimes : deux décimales", () => {
    assert.match(formatOfficialFee(7.5, "EUR", "fr"), /^7,50\s?€$/u);
  });

  it("devise inconnue : montant seul", () => {
    assert.equal(formatOfficialFee(12, null, "fr"), "12");
  });
});
