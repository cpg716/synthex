import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import test from "node:test";

interface LineMessage {
  kind: string;
  [key: string]: unknown;
}

test("adapter subprocess emits startup and initialize response over stdio boundary", async () => {
  const entryFile = path.resolve(process.cwd(), "src/index.ts");

  const child = spawn(process.execPath, ["--import", "tsx", entryFile], {
    cwd: process.cwd(),
    stdio: ["pipe", "pipe", "inherit"]
  });

  let buffer = "";
  const lines: LineMessage[] = [];
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) {
        continue;
      }
      lines.push(JSON.parse(trimmed) as LineMessage);
    }
  });

  child.stdin.write(
    `${JSON.stringify({
      requestId: "init-smoke",
      type: "initialize",
      payload: {
        host: "smoke-test",
        protocolVersion: "acp-stdio-v1"
      }
    })}\n`
  );

  await new Promise((resolve) => setTimeout(resolve, 2500));
  child.kill("SIGTERM");

  assert.equal(lines.length >= 2, true);
  assert.equal(lines[0]?.kind, "startup");
  assert.equal(lines[1]?.kind === "response" || lines[2]?.kind === "response", true);
});
