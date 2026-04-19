import { mapLatestResultSnapshot, mapPlanResponseToZed, mapResumeResponseToZed } from "./message-mapper.js";
import { AgentServerClient, type AgentServerClientConfig } from "../transport/agent-server-client.js";
import { buildTaskWithEditorContext } from "../utils/context-prompt.js";
import type { AgentSessionApprovalsResponse, ZedResumeResult, ZedSessionStartResult, ZedTaskRequest } from "../types.js";

export interface SessionBridgeOptions {
  client?: AgentServerClient;
  clientConfig?: AgentServerClientConfig;
}

export class ZedSessionBridge {
  private readonly client: AgentServerClient;
  private activeSessionId: string | null = null;
  private readonly sessionByWorkspace = new Map<string, string>();

  constructor(options: SessionBridgeOptions = {}) {
    this.client = options.client ?? new AgentServerClient(options.clientConfig);
  }

  getSessionIdForWorkspace(repoPath: string): string | null {
    return this.sessionByWorkspace.get(repoPath) ?? null;
  }

  async ensureSession(input: {
    task: string;
    workflowProfile?: "bugfix" | "refactor" | "feature" | "investigation" | "test_fix" | "review";
    editorContext: ZedTaskRequest["editorContext"];
    sessionId?: string;
    verificationCommand?: string;
    browserVerification?: ZedTaskRequest["browserVerification"];
  }): Promise<AgentSessionApprovalsResponse> {
    const inheritedSessionId = input.sessionId ?? this.sessionByWorkspace.get(input.editorContext.repoPath);
    const session = await this.client.createOrContinueSession({
      sessionId: inheritedSessionId ?? undefined,
      repoPath: input.editorContext.repoPath,
      task: input.task,
      workflowProfile: input.workflowProfile,
      entryFile: input.editorContext.currentFilePath,
      verificationCommand: input.verificationCommand,
      browserVerification: input.browserVerification
    });
    this.activeSessionId = session.sessionId;
    this.sessionByWorkspace.set(input.editorContext.repoPath, session.sessionId);
    return session;
  }

  async startOrContinueTask(input: ZedTaskRequest): Promise<ZedSessionStartResult> {
    const inheritedSessionId = input.sessionId ?? this.sessionByWorkspace.get(input.editorContext.repoPath);
    const taskWithContext = buildTaskWithEditorContext(input.task, input.editorContext);
    const response = await this.client.planTask({
      sessionId: inheritedSessionId ?? undefined,
      repoPath: input.editorContext.repoPath,
      task: taskWithContext,
      workflowProfile: input.workflowProfile,
      entryFile: input.editorContext.currentFilePath,
      verificationCommand: input.verificationCommand,
      browserVerification: input.browserVerification
    });

    this.activeSessionId = response.sessionId;
    this.sessionByWorkspace.set(input.editorContext.repoPath, response.sessionId);
    return mapPlanResponseToZed(response);
  }

  async listPendingApprovals(sessionId?: string): Promise<AgentSessionApprovalsResponse> {
    const resolvedSessionId = sessionId ?? this.activeSessionId;
    if (!resolvedSessionId) {
      throw new Error("No active session available for approvals.");
    }
    return this.client.listPendingApprovals(resolvedSessionId);
  }

  async decideApproval(input: {
    approvalId: string;
    decision: "approve" | "deny" | "cancel";
    sessionId?: string;
  }): Promise<{ sessionId: string; status: string }> {
    const resolvedSessionId = input.sessionId ?? this.activeSessionId;
    if (!resolvedSessionId) {
      throw new Error("No active session available for approval decision.");
    }

    const decided = await this.client.decideApproval(resolvedSessionId, input.approvalId, input.decision);
    this.activeSessionId = decided.sessionId;
    return decided;
  }

  async resumeSession(input?: {
    sessionId?: string;
    verificationCommand?: string;
    browserVerification?: {
      url: string;
      timeoutMs?: number;
      maxContentChars?: number;
    };
  }): Promise<ZedResumeResult> {
    const resolvedSessionId = input?.sessionId ?? this.activeSessionId;
    if (!resolvedSessionId) {
      throw new Error("No active session available to resume.");
    }

    const resumed = await this.client.resumeSession({
      sessionId: resolvedSessionId,
      verificationCommand: input?.verificationCommand,
      browserVerification: input?.browserVerification
    });
    this.activeSessionId = resumed.sessionId;
    return mapResumeResponseToZed(resumed);
  }

  async getLatestSessionResult(input?: {
    sessionId?: string;
    repoPath?: string;
  }): Promise<{ sessionId: string; latest: unknown }> {
    const resolvedSessionId = input?.sessionId ?? this.activeSessionId;
    const latest = await this.client.getLatestSessionResult({
      sessionId: resolvedSessionId ?? undefined,
      repoPath: input?.repoPath
    });
    this.activeSessionId = latest.sessionId;
    if (input?.repoPath) {
      this.sessionByWorkspace.set(input.repoPath, latest.sessionId);
    }

    return {
      sessionId: latest.sessionId,
      latest: mapLatestResultSnapshot(latest.latestResult)
    };
  }
}
