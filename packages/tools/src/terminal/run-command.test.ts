import assert from "node:assert/strict";
import test from "node:test";
import { runVerificationCommand } from "./run-command.js";

test("runVerificationCommand captures successful output", async () => {
  const result = await runVerificationCommand({
    traceId: "trace-success",
    cwd: process.cwd(),
    command: `${process.execPath} -e "console.log('verify-ok')"`
  });

  assert.equal(result.success, true);
  assert.equal(result.exitCode, 0);
  assert.equal(result.stdout.includes("verify-ok"), true);
  assert.equal(result.timedOut, false);
});

test("runVerificationCommand times out bounded command", async () => {
  const result = await runVerificationCommand({
    traceId: "trace-timeout",
    cwd: process.cwd(),
    command: `${process.execPath} -e "setTimeout(() => console.log('done'), 500)"`,
    timeoutMs: 50
  });

  assert.equal(result.success, false);
  assert.equal(result.timedOut, true);
  assert.equal(result.summary.includes("timed out"), true);
});

test("runVerificationCommand truncates oversized output", async () => {
  const result = await runVerificationCommand({
    traceId: "trace-truncate",
    cwd: process.cwd(),
    command: `${process.execPath} -e "process.stdout.write('x'.repeat(3000))"`,
    maxOutputChars: 100
  });

  assert.equal(result.success, true);
  assert.equal(result.stdout.length, 100);
  assert.equal(result.trace.outputTruncated, true);
});
