import assert from "node:assert/strict";
import test from "node:test";
import { inspectPage, openPage, runBrowserVerification } from "./run-browser-verification.js";

test("openPage fetches localhost page and bounds content", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    return {
      ok: true,
      status: 200,
      url: "http://localhost:3000/",
      text: async () => "<html><head><title>Dev App</title></head><body><h1>Hello</h1></body></html>"
    } as Response;
  }) as typeof fetch;

  try {
    const opened = await openPage({
      url: "http://localhost:3000",
      maxContentChars: 50
    });
    assert.equal(opened.status, 200);
    assert.equal(opened.finalUrl, "http://localhost:3000/");
    assert.equal(opened.outputTruncated, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("inspectPage extracts title/headings/links summary", () => {
  const inspected = inspectPage({
    finalUrl: "http://localhost:5173/",
    status: 200,
    html: "<title>My App</title><h1>Dashboard</h1><a href=\"/settings\">Settings</a>"
  });
  assert.equal(inspected.success, true);
  assert.equal(inspected.title, "My App");
  assert.equal(inspected.pageState.headings[0], "Dashboard");
  assert.equal(inspected.pageState.links[0], "/settings");
});

test("runBrowserVerification returns failure object for non-localhost URL", async () => {
  const result = await runBrowserVerification("trace-browser-fail", {
    url: "https://example.com"
  });
  assert.equal(result.success, false);
  assert.equal(result.error?.includes("restricted"), true);
  assert.equal(result.trace.action, "run_browser_verification");
});
