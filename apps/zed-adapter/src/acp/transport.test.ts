import assert from "node:assert/strict";
import test from "node:test";
import { AcpTransport } from "./transport.js";
import type { ZedRuntimeEvent, ZedRuntimeRequest, ZedRuntimeResponse } from "../types.js";

test("AcpTransport routes parsed message to runtime handler", async () => {
  const captured: ZedRuntimeRequest[] = [];
  const runtime = {
    async handleRequest(request: ZedRuntimeRequest, emit?: (event: ZedRuntimeEvent) => void): Promise<ZedRuntimeResponse> {
      captured.push(request);
      emit?.({
        type: "task_accepted",
        requestId: request.requestId
      });
      return {
        ok: true,
        requestId: request.requestId,
        type: request.type,
        data: { ok: true }
      };
    }
  };

  const transport = new AcpTransport({ runtime: runtime as any });
  const events: ZedRuntimeEvent[] = [];
  const response = await transport.handleMessage(
    JSON.stringify({
      kind: "request",
      request: {
        requestId: "m1",
        type: "list_approvals",
        payload: {}
      }
    }),
    (event) => events.push(event)
  );

  assert.equal(response.ok, true);
  assert.equal(captured.length, 1);
  assert.equal(captured[0]?.type, "list_approvals");
  assert.equal(events[0]?.type, "task_accepted");
});

test("AcpTransport returns structured error for malformed JSON", async () => {
  const transport = new AcpTransport({
    runtime: {
      async handleRequest(): Promise<ZedRuntimeResponse> {
        throw new Error("should not be called");
      }
    } as any
  });

  const events: ZedRuntimeEvent[] = [];
  const response = await transport.handleMessage("{bad-json", (event) => events.push(event));

  assert.equal(response.ok, false);
  if (!response.ok) {
    assert.equal(response.error.message.includes("Malformed ACP message JSON"), true);
    assert.equal(response.error.code, "MALFORMED_REQUEST_ENVELOPE");
  }
  assert.equal(events[0]?.type, "runtime_error");
});

test("AcpTransport returns structured error for unknown request type", async () => {
  const transport = new AcpTransport({
    runtime: {
      async handleRequest(): Promise<ZedRuntimeResponse> {
        throw new Error("should not be called");
      }
    } as any
  });

  const response = await transport.handleMessage(
    JSON.stringify({
      requestId: "u1",
      type: "unknown_type",
      payload: {}
    })
  );

  assert.equal(response.ok, false);
  if (!response.ok) {
    assert.equal(response.error.message.includes("Unknown ACP request type"), true);
    assert.equal(response.error.code, "MALFORMED_REQUEST_ENVELOPE");
  }
});
