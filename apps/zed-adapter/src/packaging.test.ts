import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import test from "node:test";

test("packaging metadata contains stdio command and args", async () => {
  const packagingPath = path.resolve(process.cwd(), "packaging/zed-external-agent.json");
  const raw = await fs.readFile(packagingPath, "utf8");
  const parsed = JSON.parse(raw) as Record<string, unknown>;

  assert.equal(parsed.transport, "stdio");
  assert.equal(parsed.command, "pnpm");
  const args = parsed.args as unknown[];
  assert.ok(Array.isArray(args));
  assert.equal(args.includes("start"), true);
});
