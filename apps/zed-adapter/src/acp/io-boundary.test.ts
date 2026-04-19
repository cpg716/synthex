import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import test from "node:test";
import { AcpIoBoundary } from "./io-boundary.js";
import type { ZedRuntimeResponse } from "../types.js";

function readJsonLines(buffer: string): Array<Record<string, unknown>> {
  return buffer
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

test("AcpIoBoundary emits startup envelope on start", () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let outputBuffer = "";
  output.on("data", (chunk: Buffer | string) => {
    outputBuffer += chunk.toString();
  });

  const boundary = new AcpIoBoundary({
    input,
    output,
    transport: {
      async handleMessage(): Promise<ZedRuntimeResponse> {
        return {
          ok: true,
          requestId: "noop",
          type: "get_latest_session_result",
          data: null
        };
      }
    } as any
  });

  boundary.start();
  boundary.stop();

  const lines = readJsonLines(outputBuffer);
  assert.equal(lines.length >= 1, true);
  assert.equal(lines[0]?.protocol, "acp-stdio-v1");
  assert.equal(lines[0]?.kind, "startup");
});

test("AcpIoBoundary writes runtime events and response over output channel", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let outputBuffer = "";
  output.on("data", (chunk: Buffer | string) => {
    outputBuffer += chunk.toString();
  });

  const boundary = new AcpIoBoundary({
    input,
    output,
    emitStartup: false,
    transport: {
      async handleMessage(_input: string, onEvent?: (event: any) => void): Promise<ZedRuntimeResponse> {
        onEvent?.({
          type: "task_accepted",
          requestId: "r1"
        });
        return {
          ok: true,
          requestId: "r1",
          type: "list_approvals",
          data: {
            sessionId: "sess-1"
          }
        };
      }
    } as any
  });

  await boundary.processLine('{"requestId":"r1","type":"list_approvals","payload":{}}');

  const lines = readJsonLines(outputBuffer);
  assert.equal(lines.length, 2);
  assert.equal(lines[0]?.protocol, "acp-stdio-v1");
  assert.equal(lines[0]?.kind, "event");
  assert.equal((lines[0]?.event as Record<string, unknown>)?.type, "task_accepted");
  assert.equal(lines[1]?.kind, "response");
  assert.equal(((lines[1]?.response as Record<string, unknown>)?.ok), true);
});

test("AcpIoBoundary returns structured malformed input response", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let outputBuffer = "";
  output.on("data", (chunk: Buffer | string) => {
    outputBuffer += chunk.toString();
  });

  const boundary = new AcpIoBoundary({
    input,
    output,
    emitStartup: false
  });

  await boundary.processLine("{bad");

  const lines = readJsonLines(outputBuffer);
  assert.equal(lines.length, 2);
  assert.equal(lines[1]?.protocol, "acp-stdio-v1");
  assert.equal(lines[0]?.kind, "event");
  assert.equal((lines[0]?.event as Record<string, unknown>)?.type, "runtime_error");
  assert.equal(lines[1]?.kind, "response");
  assert.equal(((lines[1]?.response as Record<string, unknown>)?.ok), false);
});

test("AcpIoBoundary emits transport_error when transport throws", async () => {
  const output = new PassThrough();
  let outputBuffer = "";
  output.on("data", (chunk: Buffer | string) => {
    outputBuffer += chunk.toString();
  });

  const boundary = new AcpIoBoundary({
    output,
    emitStartup: false,
    transport: {
      async handleMessage(): Promise<ZedRuntimeResponse> {
        throw new Error("transport crashed");
      }
    } as any
  });

  await boundary.processLine('{"requestId":"r2","type":"list_approvals","payload":{}}');
  const lines = readJsonLines(outputBuffer);
  assert.equal(lines.length, 1);
  assert.equal(lines[0]?.protocol, "acp-stdio-v1");
  assert.equal(lines[0]?.kind, "transport_error");
  assert.equal(((lines[0]?.error as Record<string, unknown>)?.code), "TRANSPORT_PROCESSING_FAILURE");
});
