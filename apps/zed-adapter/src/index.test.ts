import assert from "node:assert/strict";
import test from "node:test";
import { createAdapterRuntime } from "./index.js";

test("createAdapterRuntime builds manifest, runtime, transport, and IO boundary", () => {
  const runtime = createAdapterRuntime();
  assert.equal(runtime.manifest.name, "local-cursor-zed-adapter");
  assert.ok(runtime.bridge);
  assert.ok(runtime.runtime);
  assert.ok(runtime.transport);
  assert.ok(runtime.ioBoundary);
});
