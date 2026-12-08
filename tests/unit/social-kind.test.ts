import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { googleMapsUrl } from "../../src/lib/geo/maps-link";
import { displayHost, socialKind } from "../../src/lib/shops/social-kind";

describe("lien de boutique", () => {
  it("reconnaît les réseaux d'après le domaine, sinon un site", () => {
    assert.equal(socialKind("https://www.instagram.com/banzai"), "instagram");
    assert.equal(socialKind("https://web.facebook.com/x"), "facebook");
    assert.equal(socialKind("https://discord.gg/abc"), "discord");
    assert.equal(socialKind("https://x.com/shop"), "x");
    assert.equal(socialKind("https://notinstagram.com/x"), null);
    assert.equal(displayHost("https://www.ultrajeux.com/"), "ultrajeux.com");
  });

  it("lien Google Maps avec l'identifiant du lieu", () => {
    assert.equal(
      googleMapsUrl("Banzai, Puerto", "ChIJ_x"),
      "https://www.google.com/maps/search/?api=1&query=Banzai%2C%20Puerto&query_place_id=ChIJ_x",
    );
  });
});
