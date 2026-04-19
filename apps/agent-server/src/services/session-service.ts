import { promises as fs } from "node:fs";
import path from "node:path";
import type {
  BrowserVerificationInput,
  BrowserVerificationResult,
  ContextTrace,
  ExecutionTrace,
  PatchPreview,
  TaskPlan,
  ToolGovernorDecisionTrace,
  VerificationResult
} from "@local-cursor/shared";
import { ToolGovernor } from "@local-cursor/tool-governor";
import { runBrowserVerification, runVerificationCommand } from "@local-cursor/tools";

export type SessionStatus = "active" | "awaiting_approval" | "ready_to_resume" | "applied" | "denied" | "failed";
export type ApprovalDecision = "approve" | "deny" | "cancel";
export type ApprovalStatus = "pending" | "approved" | "denied" | "cancelled" | "applied";

export interface PendingApproval {
  id: string;
  action: "write_file";
  status: ApprovalStatus;
  reason: string;
  traceId: string;
  targetFilePath: string;
  patchPreview: PatchPreview;
  createdAt: string;
  decidedAt?: string;
}

export interface SessionResultSnapshot {
  classification: unknown;
  promptShape: unknown;
  plan: TaskPlan;
  patchPreview: PatchPreview | null;
  verificationResult: VerificationResult | null;
  browserVerificationResult: BrowserVerificationResult | null;
  executionTrace: ExecutionTrace | null;
  contextTrace: ContextTrace | null;
  toolGovernorAudit: unknown[];
}

export interface TaskSessionRecord {
  id: string;
  repoPath: string;
  task: string;
  entryFile?: string;
  defaultVerificationCommand?: string;
  defaultBrowserVerification?: BrowserVerificationInput;
  status: SessionStatus;
  createdAt: string;
  updatedAt: string;
  pendingApprovals: PendingApproval[];
  latestResult: SessionResultSnapshot | null;
  governor: ToolGovernor;
}

export interface PlanSessionInput {
  sessionId?: string;
  repoPath: string;
  task: string;
  entryFile?: string;
  verificationCommand?: string;
  browserVerification?: BrowserVerificationInput;
}

export interface PlanResultInput {
  classification: unknown;
  promptShape: unknown;
  plan: TaskPlan;
  patchPreview: PatchPreview | null;
  verificationResult?: VerificationResult | null;
  browserVerificationResult?: BrowserVerificationResult | null;
  executionTrace: ExecutionTrace | null;
  contextTrace: ContextTrace | null;
  toolGovernorAudit: unknown[];
}

const sessions = new Map<string, TaskSessionRecord>();

function nowIso(): string {
  return new Date().toISOString();
}

function createSessionId(): string {
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createApprovalId(): string {
  return `approval-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createOrContinueSession(input: PlanSessionInput): TaskSessionRecord {
  if (input.sessionId) {
    const existing = sessions.get(input.sessionId);
    if (existing) {
      existing.task = input.task;
      existing.repoPath = input.repoPath;
      existing.entryFile = input.entryFile;
      existing.defaultVerificationCommand = input.verificationCommand;
      existing.defaultBrowserVerification = input.browserVerification;
      existing.updatedAt = nowIso();
      return existing;
    }
  }

  const id = input.sessionId ?? createSessionId();
  const session: TaskSessionRecord = {
    id,
    repoPath: input.repoPath,
    task: input.task,
    entryFile: input.entryFile,
    defaultVerificationCommand: input.verificationCommand,
    defaultBrowserVerification: input.browserVerification,
    status: "active",
    createdAt: nowIso(),
    updatedAt: nowIso(),
    pendingApprovals: [],
    latestResult: null,
    governor: new ToolGovernor()
  };
  sessions.set(id, session);
  return session;
}

export function getSession(sessionId: string): TaskSessionRecord | null {
  return sessions.get(sessionId) ?? null;
}

export function listPendingApprovals(sessionId: string): PendingApproval[] {
  const session = sessions.get(sessionId);
  if (!session) {
    return [];
  }

  return session.pendingApprovals.filter((approval) => approval.status === "pending");
}

export function recordPlanResult(
  sessionId: string,
  input: PlanResultInput
): { session: TaskSessionRecord; createdApproval: PendingApproval | null } {
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  session.latestResult = {
    classification: input.classification,
    promptShape: input.promptShape,
    plan: input.plan,
    patchPreview: input.patchPreview,
    verificationResult: input.verificationResult ?? null,
    browserVerificationResult: input.browserVerificationResult ?? null,
    executionTrace: input.executionTrace,
    contextTrace: input.contextTrace,
    toolGovernorAudit: input.toolGovernorAudit
  };

  let createdApproval: PendingApproval | null = null;
  if (input.patchPreview) {
    for (const existing of session.pendingApprovals) {
      if (existing.status === "pending") {
        existing.status = "cancelled";
        existing.decidedAt = nowIso();
      }
    }

    const decision = session.governor.evaluateAction({
      traceId: input.executionTrace?.traceId ?? `trace-${Date.now()}`,
      sessionId: session.id,
      action: "write_file"
    });

    const decisionTrace: ToolGovernorDecisionTrace = {
      traceId: decision.traceId,
      action: decision.action,
      risk: decision.risk,
      result: decision.result,
      reason: decision.reason
    };
    input.executionTrace?.toolDecisions.push(decisionTrace);

    if (decision.result === "requires-approval") {
      const approval: PendingApproval = {
        id: createApprovalId(),
        action: "write_file",
        status: "pending",
        reason: decision.reason,
        traceId: decision.traceId,
        targetFilePath: input.patchPreview.filePath,
        patchPreview: input.patchPreview,
        createdAt: nowIso()
      };
      session.pendingApprovals.push(approval);
      session.status = "awaiting_approval";
      createdApproval = approval;
    }
  }

  session.updatedAt = nowIso();
  return { session, createdApproval };
}

export function decideApproval(
  sessionId: string,
  approvalId: string,
  decision: ApprovalDecision
): PendingApproval {
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  const approval = session.pendingApprovals.find((item) => item.id === approvalId);
  if (!approval) {
    throw new Error(`Approval not found: ${approvalId}`);
  }
  if (approval.status !== "pending") {
    return approval;
  }

  if (decision === "approve") {
    approval.status = "approved";
    session.status = "ready_to_resume";
    session.governor.rememberApproval(session.id, approval.action);
  } else if (decision === "deny") {
    approval.status = "denied";
    session.status = "denied";
  } else {
    approval.status = "cancelled";
    session.status = "active";
  }

  approval.decidedAt = nowIso();
  session.updatedAt = nowIso();
  return approval;
}

function isPathInsideRepo(repoPath: string, targetPath: string): boolean {
  const resolvedRepo = path.resolve(repoPath);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget === resolvedRepo || resolvedTarget.startsWith(`${resolvedRepo}${path.sep}`);
}

function countOccurrences(source: string, token: string): number {
  if (!token) {
    return 0;
  }

  let count = 0;
  let index = 0;
  while (true) {
    const found = source.indexOf(token, index);
    if (found < 0) {
      break;
    }
    count += 1;
    index = found + token.length;
  }

  return count;
}

export interface ResumeSessionInput {
  verificationCommand?: string;
  browserVerification?: BrowserVerificationInput;
}

export async function resumeSession(
  sessionId: string,
  input: ResumeSessionInput = {}
): Promise<{
  session: TaskSessionRecord;
  applied: boolean;
  message: string;
  verificationResult: VerificationResult | null;
  browserVerificationResult: BrowserVerificationResult | null;
}> {
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  const approval = session.pendingApprovals.find((item) => item.status === "approved");
  if (!approval) {
    return {
      session,
      applied: false,
      message: "No approved pending action to resume.",
      verificationResult: null,
      browserVerificationResult: null
    };
  }

  const decision = session.governor.evaluateAction({
    traceId: approval.traceId,
    sessionId: session.id,
    action: approval.action
  });

  const decisionTrace: ToolGovernorDecisionTrace = {
    traceId: decision.traceId,
    action: decision.action,
    risk: decision.risk,
    result: decision.result,
    reason: decision.reason
  };
  session.latestResult?.executionTrace?.toolDecisions.push(decisionTrace);
  session.latestResult = session.latestResult
    ? {
        ...session.latestResult,
        toolGovernorAudit: session.governor.getAuditRecords()
      }
    : null;

  if (decision.result !== "auto-approved") {
    return {
      session,
      applied: false,
      message: "Action is not approved by policy.",
      verificationResult: null,
      browserVerificationResult: null
    };
  }

  if (!isPathInsideRepo(session.repoPath, approval.targetFilePath)) {
    approval.status = "cancelled";
    session.status = "failed";
    session.updatedAt = nowIso();
    return {
      session,
      applied: false,
      message: "Target file path is outside repo boundary.",
      verificationResult: null,
      browserVerificationResult: null
    };
  }

  const patch = approval.patchPreview;
  if (!patch.beforeSnippet || typeof patch.beforeSnippet !== "string") {
    approval.status = "cancelled";
    session.status = "failed";
    session.updatedAt = nowIso();
    return {
      session,
      applied: false,
      message: "Patch preview beforeSnippet is invalid for apply.",
      verificationResult: null,
      browserVerificationResult: null
    };
  }

  const current = await fs.readFile(approval.targetFilePath, "utf8");
  const occurrences = countOccurrences(current, patch.beforeSnippet);
  if (occurrences !== 1) {
    approval.status = "cancelled";
    session.status = "failed";
    session.updatedAt = nowIso();
    return {
      session,
      applied: false,
      message: "Safe apply failed: beforeSnippet must match exactly once.",
      verificationResult: null,
      browserVerificationResult: null
    };
  }

  const next = current.replace(patch.beforeSnippet, patch.afterSnippet);
  console.info("[session] apply patch attempt", {
    sessionId: session.id,
    filePath: approval.targetFilePath,
    traceId: approval.traceId
  });
  await fs.writeFile(approval.targetFilePath, next, "utf8");

  approval.status = "applied";
  approval.decidedAt = nowIso();
  session.status = "applied";
  session.updatedAt = nowIso();
  console.info("[session] apply patch outcome", {
    sessionId: session.id,
    filePath: approval.targetFilePath,
    success: true
  });

  const verificationCommand =
    input.verificationCommand?.trim() ||
    session.defaultVerificationCommand?.trim() ||
    process.env.DEFAULT_VERIFICATION_COMMAND?.trim() ||
    "";
  const browserVerification = input.browserVerification ?? session.defaultBrowserVerification;

  let verificationResult: VerificationResult | null = null;
  let browserVerificationResult: BrowserVerificationResult | null = null;

  if (!verificationCommand) {
    verificationResult = null;
  } else {
    const verificationTraceId = `${approval.traceId}-verify`;
    const verificationDecision = session.governor.evaluateAction({
      traceId: verificationTraceId,
      sessionId: session.id,
      action: "run_verification_command"
    });

    session.latestResult?.executionTrace?.toolDecisions.push({
      traceId: verificationDecision.traceId,
      action: verificationDecision.action,
      risk: verificationDecision.risk,
      result: verificationDecision.result,
      reason: verificationDecision.reason
    });

    if (verificationDecision.result !== "auto-approved") {
      verificationResult = null;
    } else {
      console.info("[session] verification command run", {
        sessionId: session.id,
        command: verificationCommand,
        traceId: verificationTraceId
      });
      try {
        verificationResult = await runVerificationCommand({
          traceId: verificationTraceId,
          cwd: session.repoPath,
          command: verificationCommand
        });
      } catch (error) {
        verificationResult = {
          command: verificationCommand,
          cwd: session.repoPath,
          stdout: "",
          stderr: error instanceof Error ? error.message : "Unknown verification error.",
          exitCode: null,
          timedOut: false,
          success: false,
          summary: "Verification command could not be executed safely.",
          trace: {
            traceId: verificationTraceId,
            action: "run_verification_command",
            outputTruncated: false,
            durationMs: 0
          }
        };
      }
      console.info("[session] verification command outcome", {
        sessionId: session.id,
        success: verificationResult.success,
        exitCode: verificationResult.exitCode,
        timedOut: verificationResult.timedOut
      });
    }
  }

  if (browserVerification?.url) {
    const browserTraceBase = `${approval.traceId}-browser`;
    const openDecision = session.governor.evaluateAction({
      traceId: `${browserTraceBase}-open`,
      sessionId: session.id,
      action: "open_page"
    });
    session.latestResult?.executionTrace?.toolDecisions.push({
      traceId: openDecision.traceId,
      action: openDecision.action,
      risk: openDecision.risk,
      result: openDecision.result,
      reason: openDecision.reason
    });

    if (openDecision.result === "auto-approved") {
      const inspectDecision = session.governor.evaluateAction({
        traceId: `${browserTraceBase}-inspect`,
        sessionId: session.id,
        action: "inspect_page"
      });
      session.latestResult?.executionTrace?.toolDecisions.push({
        traceId: inspectDecision.traceId,
        action: inspectDecision.action,
        risk: inspectDecision.risk,
        result: inspectDecision.result,
        reason: inspectDecision.reason
      });

      const runDecision = session.governor.evaluateAction({
        traceId: `${browserTraceBase}-run`,
        sessionId: session.id,
        action: "run_browser_verification"
      });
      session.latestResult?.executionTrace?.toolDecisions.push({
        traceId: runDecision.traceId,
        action: runDecision.action,
        risk: runDecision.risk,
        result: runDecision.result,
        reason: runDecision.reason
      });

      if (inspectDecision.result === "auto-approved" && runDecision.result === "auto-approved") {
        console.info("[session] browser verification run", {
          sessionId: session.id,
          url: browserVerification.url,
          traceId: runDecision.traceId
        });
        browserVerificationResult = await runBrowserVerification(runDecision.traceId, browserVerification);
        console.info("[session] browser verification outcome", {
          sessionId: session.id,
          url: browserVerification.url,
          success: browserVerificationResult.success,
          status: browserVerificationResult.status
        });
      }
    }
  }

  session.latestResult = session.latestResult
    ? {
        ...session.latestResult,
        verificationResult,
        browserVerificationResult,
        toolGovernorAudit: session.governor.getAuditRecords()
      }
    : null;

  const commandMessage = !verificationCommand
    ? "no terminal verification command"
    : verificationResult
      ? verificationResult.success
        ? "terminal verification succeeded"
        : "terminal verification failed"
      : "terminal verification skipped by policy";
  const browserMessage = browserVerification?.url
    ? browserVerificationResult
      ? browserVerificationResult.success
        ? "browser verification succeeded"
        : "browser verification failed"
      : "browser verification skipped by policy"
    : "no browser verification requested";

  return {
    session,
    applied: true,
    message: `Patch preview applied; ${commandMessage}; ${browserMessage}.`,
    verificationResult,
    browserVerificationResult
  };
}
