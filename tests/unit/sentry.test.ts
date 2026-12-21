import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, vi } from "vitest";

const init = vi.fn();
const captureException = vi.fn();
const imported = vi.fn();

vi.mock("../../src/lib/client/sentry-sdk", () => {
  imported();
  return { init, captureException, dedupeIntegration: () => "dedupe", linkedErrorsIntegration: () => "linkedErrors" };
});

const context = { pathname: "/fr/cartes", serviceWorker: false };

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("sendToSentry", () => {
  it("sans clé : ne charge ni n'envoie rien", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    const { sendToSentry } = await import("../../src/lib/client/sentry");
    sendToSentry(new Error("x"), context);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(imported.mock.calls.length, 0);
    assert.equal(captureException.mock.calls.length, 0);
  });

  it("avec clé : initialise une seule fois, sans intégrations par défaut, et envoie chaque erreur", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o1.ingest.de.sentry.io/1");
    const { sendToSentry } = await import("../../src/lib/client/sentry");
    const first = new Error("un");
    sendToSentry(first, context);
    sendToSentry(new Error("deux"), { ...context, serviceWorker: true });
    await vi.waitFor(() => assert.equal(captureException.mock.calls.length, 2));
    assert.equal(init.mock.calls.length, 1);
    const options = init.mock.calls[0][0];
    assert.equal(options.defaultIntegrations, false);
    assert.deepEqual(options.integrations, ["dedupe", "linkedErrors"]);
    assert.deepEqual(captureException.mock.calls[0], [first, { tags: { serviceWorker: "false" }, extra: { page: "/cartes" } }]);
  });
});

describe("sentryPage", () => {
  it("masque les jetons et reconnaît les adresses traduites", async () => {
    const { sentryPage } = await import("../../src/lib/client/sentry");
    assert.equal(sentryPage("/fr/classeur/abc123secret"), "/classeur/[token]");
    assert.equal(sentryPage("/de/karten"), "/cartes");
    assert.equal(sentryPage("/fr/inconnue/x/y"), null);
  });
});
