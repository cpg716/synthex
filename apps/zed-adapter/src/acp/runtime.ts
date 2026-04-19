import { ZedSessionBridge } from "./session-bridge.js";
import type {
  AgentSessionApprovalsResponse,
  ZedRuntimeError,
  ZedRuntimeEvent,
  ZedRuntimeRequest,
  ZedRuntimeResponse,
  ZedSessionStartResult,
  ZedTaskRequest
} from "../types.js";

export interface RuntimeBridge {
  getSessionIdForWorkspace(repoPath: string): string | null;
  ensureSession(input: {
    task: string;
    workflowProfile?: "bugfix" | "refactor" | "feature" | "investigation" | "test_fix" | "review";
    editorContext: {
      repoPath: string;
      currentFilePath?: string;
    };
    sessionId?: string;
    verificationCommand?: string;
    browserVerification?: {
      url: string;
      timeoutMs?: number;
      maxContentChars?: number;
    };
  }): Promise<AgentSessionApprovalsResponse>;
  startOrContinueTask(input: ZedTaskRequest): Promise<ZedSessionStartResult>;
  listPendingApprovals(sessionId?: string): Promise<AgentSessionApprovalsResponse>;
  decideApproval(input: {
    approvalId: string;
    decision: "approve" | "deny" | "cancel";
    sessionId?: string;
  }): Promise<{ sessionId: string; status: string }>;
  resumeSession(input?: {
    sessionId?: string;
    verificationCommand?: string;
    browserVerification?: {
      url: string;
      timeoutMs?: number;
      maxContentChars?: number;
    };
  }): Promise<{
    sessionId: string;
    status: string;
    applied: boolean;
    message: string;
    pendingApprovals: unknown[];
    terminalVerification: unknown;
    browserVerification: unknown;
    latest: unknown;
  }>;
  getLatestSessionResult(input?: {
    sessionId?: string;
    repoPath?: string;
  }): Promise<{
    sessionId: string;
    latest: unknown;
  }>;
}

export interface AcpRuntimeOptions {
  bridge?: RuntimeBridge;
}

function toError(code: ZedRuntimeError["code"], message: string, details?: unknown): ZedRuntimeError {
  return { code, message, details };
}

function looksLikeSessionStart(value: unknown): value is ZedSessionStartResult {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return typeof candidate.sessionId === "string" && typeof candidate.sessionStatus === "string" && candidate.plan !== undefined;
}

function mapRuntimeError(error: unknown): ZedRuntimeError {
  const message = error instanceof Error ? error.message : "Unknown runtime error.";
  if (message.includes("No active session")) {
    return toError("MISSING_SESSION_ID", message);
  }
  if (message.includes("Approval not found")) {
    return toError("APPROVAL_MISMATCH", message);
  }
  return toError("BRIDGE_FAILURE", message);
}

export class AcpRuntime {
  private readonly bridge: RuntimeBridge;
  private readonly latestBySession = new Map<string, ZedSessionStartResult | unknown>();

  constructor(options: AcpRuntimeOptions = {}) {
    this.bridge = options.bridge ?? new ZedSessionBridge();
  }

  async handleRequest(
    request: ZedRuntimeRequest,
    emit?: (event: ZedRuntimeEvent) => void
  ): Promise<ZedRuntimeResponse> {
    const safeEmit = (event: ZedRuntimeEvent): void => {
      emit?.(event);
    };

    try {
      switch (request.type) {
        case "initialize": {
          return {
            ok: true,
            requestId: request.requestId,
            type: request.type,
            data: {
              protocol: "acp-stdio-v1",
              adapter: "local-cursor-zed-adapter",
              capabilities: [
                "initialize",
                "start_task",
                "continue_task",
                "list_approvals",
                "decide_approval",
                "resume_session",
                "get_latest_session_result"
              ],
              host: request.payload.host ?? "unknown",
              acceptedProtocolVersion: request.payload.protocolVersion ?? "acp-stdio-v1"
            }
          };
        }

        case "start_task":
        case "continue_task": {
          safeEmit({ type: "task_accepted", requestId: request.requestId, detail: "Task accepted by ACP runtime." });
          const ensured = await this.bridge.ensureSession({
            task: request.payload.task,
            workflowProfile: request.payload.workflowProfile,
            editorContext: request.payload.editorContext,
            sessionId: request.payload.sessionId,
            verificationCommand: request.payload.verificationCommand,
            browserVerification: request.payload.browserVerification
          });
          safeEmit({
            type: "task_running",
            requestId: request.requestId,
            sessionId: ensured.sessionId,
            detail: "Task routed to bridge."
          });

          const result = await this.bridge.startOrContinueTask(request.payload);
          if (!looksLikeSessionStart(result)) {
            const malformed = toError("MALFORMED_BRIDGE_RESPONSE", "Bridge returned malformed task result.");
            safeEmit({ type: "runtime_error", requestId: request.requestId, error: malformed });
            return {
              ok: false,
              requestId: request.requestId,
              type: request.type,
              error: malformed
            };
          }

          this.latestBySession.set(result.sessionId, result);
          safeEmit({
            type: "mapped_result_available",
            requestId: request.requestId,
            sessionId: result.sessionId,
            detail: "Mapped plan/preview/trace result is ready."
          });
          if (result.pendingApproval) {
            safeEmit({
              type: "pending_approval_available",
              requestId: request.requestId,
              sessionId: result.sessionId,
              detail: `Approval required for ${result.pendingApproval.targetFilePath}.`
            });
          }

          return {
            ok: true,
            requestId: request.requestId,
            type: request.type,
            data: result
          };
        }

        case "list_approvals": {
          const approvals = await this.bridge.listPendingApprovals(request.payload.sessionId);
          return {
            ok: true,
            requestId: request.requestId,
            type: request.type,
            data: approvals
          };
        }

        case "decide_approval": {
          const decided = await this.bridge.decideApproval({
            sessionId: request.payload.sessionId,
            approvalId: request.payload.approvalId,
            decision: request.payload.decision
          });
          return {
            ok: true,
            requestId: request.requestId,
            type: request.type,
            data: decided
          };
        }

        case "resume_session": {
          const resumed = await this.bridge.resumeSession({
            sessionId: request.payload.sessionId,
            verificationCommand: request.payload.verificationCommand,
            browserVerification: request.payload.browserVerification
          });
          this.latestBySession.set(resumed.sessionId, resumed.latest ?? resumed);
          safeEmit({
            type: "resumed_result_available",
            requestId: request.requestId,
            sessionId: resumed.sessionId,
            detail: "Session resume result is ready."
          });
          return {
            ok: true,
            requestId: request.requestId,
            type: request.type,
            data: resumed
          };
        }

        case "get_latest_session_result": {
          const cachedSessionId =
            request.payload.sessionId ??
            (request.payload.repoPath ? this.bridge.getSessionIdForWorkspace(request.payload.repoPath) : null);
          const cachedLatest = cachedSessionId ? this.latestBySession.get(cachedSessionId) ?? null : null;
          if (cachedSessionId && cachedLatest !== null) {
            return {
              ok: true,
              requestId: request.requestId,
              type: request.type,
              data: {
                sessionId: cachedSessionId,
                latest: cachedLatest
              }
            };
          }

          const latest = await this.bridge.getLatestSessionResult({
            sessionId: request.payload.sessionId,
            repoPath: request.payload.repoPath
          });
          this.latestBySession.set(latest.sessionId, latest.latest);
          return {
            ok: true,
            requestId: request.requestId,
            type: request.type,
            data: {
              sessionId: latest.sessionId,
              latest: latest.latest
            }
          };
        }

      }
    } catch (error) {
      const mapped = mapRuntimeError(error);
      safeEmit({ type: "runtime_error", requestId: request.requestId, error: mapped });
      return {
        ok: false,
        requestId: request.requestId,
        type: request.type,
        error: mapped
      };
    }
  }
}
