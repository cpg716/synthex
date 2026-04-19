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

test("zed extension.toml includes agent server targets and command wiring", async () => {
  const extensionPath = path.resolve(process.cwd(), "packaging/zed-extension/extension.toml");
  const content = await fs.readFile(extensionPath, "utf8");

  assert.equal(content.includes("[agent_servers.local-cursor]"), true);
  assert.equal(content.includes("targets.darwin-aarch64"), true);
  assert.equal(content.includes("targets.linux-x86_64"), true);
  assert.equal(content.includes("targets.windows-x86_64"), true);
  assert.equal(content.includes("cmd = \"pnpm\"") || content.includes("cmd = \"pnpm.cmd\""), true);
});

test("zed settings snippet includes local-cursor agent_servers command", async () => {
  const settingsPath = path.resolve(process.cwd(), "packaging/zed-settings-agent-servers.jsonc");
  const content = await fs.readFile(settingsPath, "utf8");

  assert.equal(content.includes("\"agent_servers\""), true);
  assert.equal(content.includes("\"local-cursor\""), true);
  assert.equal(content.includes("\"command\": \"pnpm\""), true);
});
