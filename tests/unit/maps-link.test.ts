import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { googleMapsUrl } from "../../src/lib/geo/maps-link";

describe("googleMapsUrl", () => {
  it("recherche l'adresse écrite, encodée", () => {
    assert.equal(
      googleMapsUrl("Le Dé & Co, 12 rue de l'Épée, 69001 Lyon, France"),
      "https://www.google.com/maps/search/?api=1&query=Le%20D%C3%A9%20%26%20Co%2C%2012%20rue%20de%20l'%C3%89p%C3%A9e%2C%2069001%20Lyon%2C%20France",
    );
  });
});
