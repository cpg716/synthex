import { AcpRuntime } from "./runtime.js";
import type { ZedRuntimeEvent, ZedRuntimeRequest, ZedRuntimeResponse } from "../types.js";

export interface AcpTransportOptions {
  runtime?: AcpRuntime;
}

export class AcpTransport {
  private readonly runtime: AcpRuntime;
  private static readonly VALID_REQUEST_TYPES = new Set([
    "initialize",
    "start_task",
    "continue_task",
    "list_approvals",
    "decide_approval",
    "resume_session",
    "get_latest_session_result"
  ]);

  constructor(options: AcpTransportOptions = {}) {
    this.runtime = options.runtime ?? new AcpRuntime();
  }

  async handleMessage(
    input: ZedRuntimeRequest | string,
    onEvent?: (event: ZedRuntimeEvent) => void
  ): Promise<ZedRuntimeResponse> {
    try {
      const parsed = this.parseInput(input);
      return this.runtime.handleRequest(parsed, onEvent);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Malformed ACP message.";
      const parseError = message.includes("Malformed ACP") || message.includes("Unknown ACP request type");
      const fallbackType = typeof input === "string" ? "get_latest_session_result" : input.type;
      const fallbackRequestId =
        typeof input === "string" ? "unknown-request" : input.requestId;
      const errorResponse: ZedRuntimeResponse = {
        ok: false,
        requestId: fallbackRequestId,
        type: fallbackType,
        error: {
          code: parseError ? "MALFORMED_REQUEST_ENVELOPE" : "BRIDGE_FAILURE",
          message,
          details: typeof input === "string" ? input.slice(0, 200) : input
        }
      };
      onEvent?.({
        type: "runtime_error",
        requestId: fallbackRequestId,
        error: errorResponse.error
      });
      return errorResponse;
    }
  }

  private parseInput(input: ZedRuntimeRequest | string): ZedRuntimeRequest {
    if (typeof input !== "string") {
      return input;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(input);
    } catch {
      throw new Error("Malformed ACP message JSON.");
    }

    if (!parsed || typeof parsed !== "object") {
      throw new Error("Malformed ACP message payload.");
    }

    let candidate = parsed as Record<string, unknown>;
    if (candidate.kind === "request" && typeof candidate.request === "object" && candidate.request !== null) {
      candidate = candidate.request as Record<string, unknown>;
    }

    if (typeof candidate.requestId !== "string" || typeof candidate.type !== "string") {
      throw new Error("Malformed ACP message fields.");
    }
    if (!AcpTransport.VALID_REQUEST_TYPES.has(candidate.type)) {
      throw new Error(`Unknown ACP request type: ${candidate.type}`);
    }

    return candidate as unknown as ZedRuntimeRequest;
  }
}
