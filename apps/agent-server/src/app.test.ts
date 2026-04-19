import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./app.js";

test("health and ready routes expose startup/readiness state", async () => {
  const originalBaseUrl = process.env.LM_STUDIO_BASE_URL;
  delete process.env.LM_STUDIO_BASE_URL;

  const app = await createApp({ port: 8899 });
  try {
    const health = await app.inject({
      method: "GET",
      url: "/health"
    });
    assert.equal(health.statusCode, 200);
    assert.deepEqual(health.json(), {
      ok: true,
      service: "agent-server",
      port: 8899
    });

    const ready = await app.inject({
      method: "GET",
      url: "/ready"
    });
    assert.equal(ready.statusCode, 200);
    const body = ready.json() as Record<string, any>;
    assert.equal(body.service, "agent-server");
    assert.equal(body.port, 8899);
    assert.equal(body.config.lmStudioBaseUrl, "http://127.0.0.1:1234/v1");
    assert.equal(Array.isArray(body.warnings), true);
    assert.equal(body.warnings[0].includes("LM Studio endpoint not set"), true);
  } finally {
    if (originalBaseUrl) {
      process.env.LM_STUDIO_BASE_URL = originalBaseUrl;
    } else {
      delete process.env.LM_STUDIO_BASE_URL;
    }
    await app.close();
  }
});
