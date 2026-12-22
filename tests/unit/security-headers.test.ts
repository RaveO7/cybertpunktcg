import assert from "node:assert/strict";
import { describe, it } from "vitest";
import nextConfig from "../../next.config";

describe("en-têtes de sécurité", () => {
  it("permettent un cadre de même origine (carte des clics) et l'interdisent à tout autre site", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const site = rules.find((rule) => rule.source === "/:path*");
    const header = (key: string) => site?.headers.find((entry) => entry.key === key)?.value ?? "";
    assert.equal(header("X-Frame-Options"), "SAMEORIGIN");
    assert.match(header("Content-Security-Policy"), /frame-ancestors 'self';/);
  });
});
