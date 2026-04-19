import {
  existsSync,
  mkdirSync,
  promises as fs,
  readFileSync,
  renameSync,
  writeFileSync
} from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  BrowserVerificationInput,
  BrowserVerificationResult,
  ControlModelTaskClassification,
  ContextTrace,
  ExecutionTrace,
  PatchPreview,
  TaskPlan,
  ToolGovernorDecisionTrace,
  VerificationPolicyDecision,
  UnifiedVerificationResult,
  VerificationResult,
  WorkflowKind,
  WorkflowProfile
} from "@synthex/shared";
import { ToolGovernor } from "@synthex/tool-governor";
import { runBrowserVerification, runVerificationCommand } from "@synthex/tools";
import { z } from "zod";
import {
  resolveVerificationPolicy,
  resolveWorkflowProfile
} from "./workflow-policy.js";
import { buildUnifiedVerificationResult } from "./verification-policy.js";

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
  classification: ControlModelTaskClassification;
  workflowProfile: WorkflowProfile;
  verificationPolicy: VerificationPolicyDecision;
  promptShape: unknown;
  plan: TaskPlan;
  patchPreview: PatchPreview | null;
  verificationResult: VerificationResult | null;
  browserVerificationResult: BrowserVerificationResult | null;
  unifiedVerification: UnifiedVerificationResult;
  executionTrace: ExecutionTrace | null;
  contextTrace: ContextTrace | null;
  toolGovernorAudit: unknown[];
}

export interface TaskSessionRecord {
  id: string;
  repoPath: string;
  task: string;
  selectedWorkflowProfile?: WorkflowKind;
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
  workflowProfile?: WorkflowKind;
  entryFile?: string;
  verificationCommand?: string;
  browserVerification?: BrowserVerificationInput;
}

export interface PlanResultInput {
  classification: ControlModelTaskClassification;
  workflowProfileOverride?: WorkflowKind;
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
const DEFAULT_SESSION_STORE_PATH = path.join(os.homedir(), ".synthex", "agent-server", "sessions.v1.json");

const taskPlanSchema = z.object({
  summary: z.string(),
  assumptions: z.array(z.string()),
  candidateFiles: z.array(z.string()),
  steps: z.array(z.string()),
  risks: z.array(z.string()),
  confidence: z.number()
});

const patchPreviewSchema = z.object({
  filePath: z.string(),
  beforeSnippet: z.string(),
  afterSnippet: z.string(),
  rationale: z.string(),
  confidence: z.number(),
  diffMetadata: z.object({
    beforeLength: z.number(),
    afterLength: z.number(),
    beforeLines: z.number(),
    afterLines: z.number(),
    lineDelta: z.number()
  }).optional()
});

const pendingApprovalSchema = z.object({
  id: z.string(),
  action: z.literal("write_file"),
  status: z.enum(["pending", "approved", "denied", "cancelled", "applied"]),
  reason: z.string(),
  traceId: z.string(),
  targetFilePath: z.string(),
  patchPreview: patchPreviewSchema,
  createdAt: z.string(),
  decidedAt: z.string().optional()
});

const sessionResultSnapshotSchema = z.object({
  classification: z.object({
    workflow: z.enum(["bugfix", "refactor", "feature", "investigation", "test_fix", "review"]),
    confidence: z.number(),
    rationale: z.string()
  }),
  workflowProfile: z.object({
    name: z.enum(["bugfix", "refactor", "feature", "investigation", "test_fix", "review"]),
    autonomyLevel: z.enum(["conservative", "balanced"]),
    applyMode: z.enum(["preview_only", "approval_gated"]),
    executionBudget: z.object({
      maxSteps: z.union([z.literal(1), z.literal(2)]),
      allowGrep: z.boolean(),
      allowExtraFileRead: z.boolean()
    }),
    verificationDefaults: z.object({
      terminal: z.enum(["required", "optional", "skipped"]),
      browser: z.enum(["required", "optional", "skipped"])
    }),
    reasons: z.array(z.string())
  }).optional(),
  verificationPolicy: z.object({
    workflow: z.enum(["bugfix", "refactor", "feature", "investigation", "test_fix", "review"]),
    terminal: z.enum(["required", "optional", "skipped"]),
    browser: z.enum(["required", "optional", "skipped"]),
    applyMode: z.enum(["preview_only", "approval_gated"]),
    autonomyLevel: z.enum(["conservative", "balanced"]),
    reasons: z.array(z.string())
  }).optional(),
  promptShape: z.unknown(),
  plan: taskPlanSchema,
  patchPreview: patchPreviewSchema.nullable(),
  verificationResult: z.unknown().nullable(),
  browserVerificationResult: z.unknown().nullable(),
  unifiedVerification: z.object({
    overallStatus: z.enum(["pass", "fail", "partial", "not_run"]),
    verificationDecision: z.enum(["verified", "failed", "incomplete", "not_run"]),
    policyDecision: z.object({
      workflow: z.enum(["bugfix", "refactor", "feature", "investigation", "test_fix", "review"]),
      terminal: z.enum(["required", "optional", "skipped"]),
      browser: z.enum(["required", "optional", "skipped"]),
      applyMode: z.enum(["preview_only", "approval_gated"]),
      autonomyLevel: z.enum(["conservative", "balanced"]),
      reasons: z.array(z.string())
    }),
    terminal: z.object({
      ran: z.boolean(),
      requirement: z.enum(["required", "optional", "skipped"]),
      status: z.enum(["pass", "fail", "not_run", "skipped"]),
      summary: z.string(),
      traceId: z.string().nullable(),
      source: z.enum(["terminal", "browser"])
    }).nullable(),
    browser: z.object({
      ran: z.boolean(),
      requirement: z.enum(["required", "optional", "skipped"]),
      status: z.enum(["pass", "fail", "not_run", "skipped"]),
      summary: z.string(),
      traceId: z.string().nullable(),
      source: z.enum(["terminal", "browser"])
    }).nullable(),
    reasons: z.array(z.string()),
    summary: z.string(),
    traceIds: z.array(z.string()),
    sourceReferences: z.array(z.string()),
    source: z.literal("verification-policy-v1")
  }).optional(),
  executionTrace: z.unknown().nullable(),
  contextTrace: z.unknown().nullable(),
  toolGovernorAudit: z.array(z.unknown())
});

const persistedSessionSchema = z.object({
  id: z.string(),
  repoPath: z.string(),
  task: z.string(),
  selectedWorkflowProfile: z.enum(["bugfix", "refactor", "feature", "investigation", "test_fix", "review"]).optional(),
  entryFile: z.string().optional(),
  defaultVerificationCommand: z.string().optional(),
  defaultBrowserVerification: z.object({
    url: z.string(),
    timeoutMs: z.number().optional(),
    maxContentChars: z.number().optional()
  }).optional(),
  status: z.enum(["active", "awaiting_approval", "ready_to_resume", "applied", "denied", "failed"]),
  createdAt: z.string(),
  updatedAt: z.string(),
  pendingApprovals: z.array(pendingApprovalSchema),
  latestResult: sessionResultSnapshotSchema.nullable()
});

const persistedStoreSchema = z.object({
  version: z.literal(1),
  savedAt: z.string(),
  sessions: z.array(persistedSessionSchema)
});

type PersistedTaskSessionRecord = z.infer<typeof persistedSessionSchema>;
type PersistedStore = z.infer<typeof persistedStoreSchema>;

export interface SessionStoreDiagnostics {
  initialized: boolean;
  storagePath: string;
  loadedSessions: number;
  loadErrors: string[];
  saveErrors: string[];
}

let sessionStorePath = process.env.AGENT_SESSION_STORE_PATH?.trim() || DEFAULT_SESSION_STORE_PATH;
let storeInitialized = false;
const storeDiagnostics: SessionStoreDiagnostics = {
  initialized: false,
  storagePath: sessionStorePath,
  loadedSessions: 0,
  loadErrors: [],
  saveErrors: []
};

function nowIso(): string {
  return new Date().toISOString();
}

function createSessionId(): string {
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createApprovalId(): string {
  return `approval-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function snapshotSession(session: TaskSessionRecord): PersistedTaskSessionRecord {
  return {
    id: session.id,
    repoPath: session.repoPath,
    task: session.task,
    selectedWorkflowProfile: session.selectedWorkflowProfile,
    entryFile: session.entryFile,
    defaultVerificationCommand: session.defaultVerificationCommand,
    defaultBrowserVerification: session.defaultBrowserVerification,
    status: session.status,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    pendingApprovals: session.pendingApprovals,
    latestResult: session.latestResult
  };
}

function restoreSession(input: PersistedTaskSessionRecord): TaskSessionRecord {
  const governor = new ToolGovernor();
  const hasApprovedWrite = input.pendingApprovals.some(
    (approval) => approval.action === "write_file" && (approval.status === "approved" || approval.status === "applied")
  );
  if (hasApprovedWrite) {
    governor.rememberApproval(input.id, "write_file");
  }
  const classification = (input.latestResult?.classification ?? {
    workflow: input.selectedWorkflowProfile ?? "investigation",
    confidence: 0.5,
    rationale: "Recovered legacy snapshot without explicit classification."
  }) as ControlModelTaskClassification;
  const recoveredProfile = input.latestResult?.workflowProfile ?? resolveWorkflowProfile({ classification });
  const recoveredPolicy = input.latestResult?.verificationPolicy ?? resolveVerificationPolicy({
    profile: recoveredProfile,
    task: input.task,
    verificationCommand: input.defaultVerificationCommand,
    browserVerification: input.defaultBrowserVerification
  });
  const recoveredUnified = input.latestResult?.unifiedVerification ?? buildUnifiedVerificationResult({
    policyDecision: recoveredPolicy,
    terminalVerification: (input.latestResult?.verificationResult ?? null) as VerificationResult | null,
    browserVerification: (input.latestResult?.browserVerificationResult ?? null) as BrowserVerificationResult | null
  });

  return {
    id: input.id,
    repoPath: input.repoPath,
    task: input.task,
    selectedWorkflowProfile: input.selectedWorkflowProfile,
    entryFile: input.entryFile,
    defaultVerificationCommand: input.defaultVerificationCommand,
    defaultBrowserVerification: input.defaultBrowserVerification,
    status: input.status,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
    pendingApprovals: input.pendingApprovals,
    latestResult: input.latestResult
      ? {
          ...input.latestResult,
          classification,
          workflowProfile: recoveredProfile,
          verificationPolicy: recoveredPolicy,
          unifiedVerification: recoveredUnified
        } as SessionResultSnapshot
      : null,
    governor
  };
}

function persistSessions(reason: string): void {
  if (!storeInitialized) {
    return;
  }

  const payload: PersistedStore = {
    version: 1,
    savedAt: nowIso(),
    sessions: Array.from(sessions.values()).map(snapshotSession)
  };

  try {
    mkdirSync(path.dirname(sessionStorePath), { recursive: true });
    const tempPath = `${sessionStorePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    writeFileSync(tempPath, JSON.stringify(payload, null, 2), "utf8");
    renameSync(tempPath, sessionStorePath);
    storeDiagnostics.storagePath = sessionStorePath;
    storeDiagnostics.loadedSessions = sessions.size;
    storeDiagnostics.saveErrors.length = 0;
    console.info("[session-store] persisted", { reason, path: sessionStorePath, sessions: sessions.size });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown store save error";
    storeDiagnostics.saveErrors.push(message);
    console.error("[session-store] persist failed", { reason, path: sessionStorePath, error: message });
  }
}

export function initializeSessionStore(options: { storagePath?: string } = {}): void {
  if (options.storagePath?.trim()) {
    sessionStorePath = path.resolve(options.storagePath.trim());
  } else if (!path.isAbsolute(sessionStorePath)) {
    sessionStorePath = path.resolve(sessionStorePath);
  }

  sessions.clear();
  storeDiagnostics.initialized = true;
  storeDiagnostics.storagePath = sessionStorePath;
  storeDiagnostics.loadedSessions = 0;
  storeDiagnostics.loadErrors.length = 0;
  storeDiagnostics.saveErrors.length = 0;

  if (!existsSync(sessionStorePath)) {
    storeInitialized = true;
    console.info("[session-store] initialized empty store", { path: sessionStorePath });
    return;
  }

  try {
    const raw = readFileSync(sessionStorePath, "utf8");
    const decoded = JSON.parse(raw) as unknown;
    const parsed = persistedStoreSchema.parse(decoded);
    for (const record of parsed.sessions) {
      sessions.set(record.id, restoreSession(record));
    }
    storeInitialized = true;
    storeDiagnostics.loadedSessions = sessions.size;
    console.info("[session-store] recovered sessions", { path: sessionStorePath, sessions: sessions.size });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown store load error";
    storeDiagnostics.loadErrors.push(message);
    console.error("[session-store] recovery failed", { path: sessionStorePath, error: message });
    try {
      const backupPath = `${sessionStorePath}.corrupt-${Date.now()}`;
      renameSync(sessionStorePath, backupPath);
      console.error("[session-store] corrupt store moved aside", { from: sessionStorePath, to: backupPath });
    } catch (renameError) {
      const renameMessage = renameError instanceof Error ? renameError.message : "Unknown rename error";
      storeDiagnostics.loadErrors.push(renameMessage);
      console.error("[session-store] failed to move corrupt store", {
        path: sessionStorePath,
        error: renameMessage
      });
    }
    storeInitialized = true;
  }
}

function ensureSessionStoreInitialized(): void {
  if (!storeInitialized) {
    initializeSessionStore();
  }
}

export function getSessionStoreDiagnostics(): SessionStoreDiagnostics {
  return {
    initialized: storeDiagnostics.initialized,
    storagePath: storeDiagnostics.storagePath,
    loadedSessions: storeDiagnostics.loadedSessions,
    loadErrors: [...storeDiagnostics.loadErrors],
    saveErrors: [...storeDiagnostics.saveErrors]
  };
}

export function resetSessionStoreForTests(): void {
  sessions.clear();
  storeInitialized = false;
  storeDiagnostics.initialized = false;
  storeDiagnostics.loadedSessions = 0;
  storeDiagnostics.loadErrors.length = 0;
  storeDiagnostics.saveErrors.length = 0;
}

export function createOrContinueSession(input: PlanSessionInput): TaskSessionRecord {
  ensureSessionStoreInitialized();
  if (input.sessionId) {
    const existing = sessions.get(input.sessionId);
    if (existing) {
      existing.task = input.task;
      existing.repoPath = input.repoPath;
      existing.selectedWorkflowProfile = input.workflowProfile;
      existing.entryFile = input.entryFile;
      existing.defaultVerificationCommand = input.verificationCommand;
      existing.defaultBrowserVerification = input.browserVerification;
      existing.updatedAt = nowIso();
      persistSessions("continue-session");
      return existing;
    }
  }

  const id = input.sessionId ?? createSessionId();
  const session: TaskSessionRecord = {
    id,
    repoPath: input.repoPath,
    task: input.task,
    selectedWorkflowProfile: input.workflowProfile,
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
  persistSessions("create-session");
  return session;
}

export function getSession(sessionId: string): TaskSessionRecord | null {
  ensureSessionStoreInitialized();
  return sessions.get(sessionId) ?? null;
}

export function getLatestSessionForRepoPath(repoPath: string): TaskSessionRecord | null {
  ensureSessionStoreInitialized();
  const resolvedRepoPath = path.resolve(repoPath);
  const matches = Array.from(sessions.values()).filter(
    (session) => path.resolve(session.repoPath) === resolvedRepoPath
  );
  if (!matches.length) {
    return null;
  }
  matches.sort((a, b) => {
    const aTime = Date.parse(a.updatedAt);
    const bTime = Date.parse(b.updatedAt);
    return bTime - aTime;
  });
  return matches[0] ?? null;
}

export function getLatestSessionResultSnapshot(sessionId: string): {
  sessionId: string;
  status: SessionStatus;
  latestResult: SessionResultSnapshot | null;
  pendingApprovals: PendingApproval[];
} | null {
  ensureSessionStoreInitialized();
  const session = sessions.get(sessionId);
  if (!session) {
    return null;
  }

  return {
    sessionId: session.id,
    status: session.status,
    latestResult: session.latestResult,
    pendingApprovals: listPendingApprovals(session.id)
  };
}

export function listPendingApprovals(sessionId: string): PendingApproval[] {
  ensureSessionStoreInitialized();
  const session = sessions.get(sessionId);
  if (!session) {
    return [];
  }

  return session.pendingApprovals.filter((approval) => approval.status === "pending");
}

function resolveSessionPolicy(session: TaskSessionRecord, input: {
  classification: ControlModelTaskClassification;
  workflowProfileOverride?: WorkflowKind;
  verificationCommand?: string;
  browserVerification?: BrowserVerificationInput;
}): {
  workflowProfile: WorkflowProfile;
  verificationPolicy: VerificationPolicyDecision;
} {
  const workflowProfile = resolveWorkflowProfile({
    classification: input.classification,
    workflowOverride: input.workflowProfileOverride ?? session.selectedWorkflowProfile
  });
  const verificationPolicy = resolveVerificationPolicy({
    profile: workflowProfile,
    task: session.task,
    verificationCommand: input.verificationCommand ?? session.defaultVerificationCommand,
    browserVerification: input.browserVerification ?? session.defaultBrowserVerification
  });

  return { workflowProfile, verificationPolicy };
}

export function recordPlanResult(
  sessionId: string,
  input: PlanResultInput
): { session: TaskSessionRecord; createdApproval: PendingApproval | null } {
  ensureSessionStoreInitialized();
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  const { workflowProfile, verificationPolicy } = resolveSessionPolicy(session, {
    classification: input.classification,
    workflowProfileOverride: input.workflowProfileOverride
  });
  session.selectedWorkflowProfile = workflowProfile.name;
  const initialUnifiedVerification = buildUnifiedVerificationResult({
    policyDecision: verificationPolicy,
    terminalVerification: input.verificationResult ?? null,
    browserVerification: input.browserVerificationResult ?? null
  });

  session.latestResult = {
    classification: input.classification,
    workflowProfile,
    verificationPolicy,
    promptShape: input.promptShape,
    plan: input.plan,
    patchPreview: input.patchPreview,
    verificationResult: input.verificationResult ?? null,
    browserVerificationResult: input.browserVerificationResult ?? null,
    unifiedVerification: initialUnifiedVerification,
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

    if (workflowProfile.applyMode === "preview_only") {
      session.status = "active";
      input.executionTrace?.toolDecisions.push({
        traceId: input.executionTrace?.traceId ?? `trace-${Date.now()}`,
        action: "write_file",
        risk: "risky",
        result: "cancelled",
        reason: `Workflow ${workflowProfile.name} is preview-only; apply is disabled.`
      });
      session.latestResult = session.latestResult
        ? {
            ...session.latestResult,
            unifiedVerification: {
              ...session.latestResult.unifiedVerification,
              reasons: [
                ...session.latestResult.unifiedVerification.reasons,
                `Preview-only workflow (${workflowProfile.name}) skipped apply and post-apply verification.`
              ],
              summary: `${session.latestResult.unifiedVerification.summary} Preview-only workflow kept this run in inspect mode.`
            }
          }
        : null;
      session.updatedAt = nowIso();
      persistSessions("record-plan-result-preview-only");
      return { session, createdApproval };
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
  persistSessions("record-plan-result");
  return { session, createdApproval };
}

export function decideApproval(
  sessionId: string,
  approvalId: string,
  decision: ApprovalDecision
): PendingApproval {
  ensureSessionStoreInitialized();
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
  persistSessions("decide-approval");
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
  unifiedVerification: UnifiedVerificationResult;
}> {
  ensureSessionStoreInitialized();
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  const approval = session.pendingApprovals.find((item) => item.status === "approved");
  if (!approval) {
    const existingUnifiedVerification = session.latestResult?.unifiedVerification ?? buildUnifiedVerificationResult({
      policyDecision: session.latestResult?.verificationPolicy ?? resolveVerificationPolicy({
        profile: resolveWorkflowProfile({
          classification: session.latestResult?.classification ?? {
            workflow: session.selectedWorkflowProfile ?? "investigation",
            confidence: 0.5,
            rationale: "Fallback classification."
          }
        }),
        task: session.task,
        verificationCommand: input.verificationCommand ?? session.defaultVerificationCommand,
        browserVerification: input.browserVerification ?? session.defaultBrowserVerification
      }),
      terminalVerification: session.latestResult?.verificationResult ?? null,
      browserVerification: session.latestResult?.browserVerificationResult ?? null
    });
    persistSessions("resume-no-approved-action");
    return {
      session,
      applied: false,
      message: "No approved pending action to resume.",
      verificationResult: null,
      browserVerificationResult: null,
      unifiedVerification: existingUnifiedVerification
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
    const blockedUnifiedVerification = session.latestResult?.unifiedVerification ?? buildUnifiedVerificationResult({
      policyDecision: session.latestResult?.verificationPolicy ?? resolveVerificationPolicy({
        profile: resolveWorkflowProfile({
          classification: session.latestResult?.classification ?? {
            workflow: session.selectedWorkflowProfile ?? "investigation",
            confidence: 0.5,
            rationale: "Fallback classification."
          }
        }),
        task: session.task,
        verificationCommand: input.verificationCommand ?? session.defaultVerificationCommand,
        browserVerification: input.browserVerification ?? session.defaultBrowserVerification
      }),
      terminalVerification: session.latestResult?.verificationResult ?? null,
      browserVerification: session.latestResult?.browserVerificationResult ?? null
    });
    persistSessions("resume-policy-blocked");
    return {
      session,
      applied: false,
      message: "Action is not approved by policy.",
      verificationResult: null,
      browserVerificationResult: null,
      unifiedVerification: blockedUnifiedVerification
    };
  }

  if (!isPathInsideRepo(session.repoPath, approval.targetFilePath)) {
    approval.status = "cancelled";
    session.status = "failed";
    session.updatedAt = nowIso();
    persistSessions("resume-path-outside-repo");
    return {
      session,
      applied: false,
      message: "Target file path is outside repo boundary.",
      verificationResult: null,
      browserVerificationResult: null,
      unifiedVerification: session.latestResult?.unifiedVerification ?? buildUnifiedVerificationResult({
        policyDecision: session.latestResult?.verificationPolicy ?? resolveVerificationPolicy({
          profile: resolveWorkflowProfile({
            classification: session.latestResult?.classification ?? {
              workflow: session.selectedWorkflowProfile ?? "investigation",
              confidence: 0.5,
              rationale: "Fallback classification."
            }
          }),
          task: session.task,
          verificationCommand: input.verificationCommand ?? session.defaultVerificationCommand,
          browserVerification: input.browserVerification ?? session.defaultBrowserVerification
        }),
        terminalVerification: null,
        browserVerification: null
      })
    };
  }

  const patch = approval.patchPreview;
  if (!patch.beforeSnippet || typeof patch.beforeSnippet !== "string") {
    approval.status = "cancelled";
    session.status = "failed";
    session.updatedAt = nowIso();
    persistSessions("resume-invalid-before-snippet");
    return {
      session,
      applied: false,
      message: "Patch preview beforeSnippet is invalid for apply.",
      verificationResult: null,
      browserVerificationResult: null,
      unifiedVerification: session.latestResult?.unifiedVerification ?? buildUnifiedVerificationResult({
        policyDecision: session.latestResult?.verificationPolicy ?? resolveVerificationPolicy({
          profile: resolveWorkflowProfile({
            classification: session.latestResult?.classification ?? {
              workflow: session.selectedWorkflowProfile ?? "investigation",
              confidence: 0.5,
              rationale: "Fallback classification."
            }
          }),
          task: session.task,
          verificationCommand: input.verificationCommand ?? session.defaultVerificationCommand,
          browserVerification: input.browserVerification ?? session.defaultBrowserVerification
        }),
        terminalVerification: null,
        browserVerification: null
      })
    };
  }

  const current = await fs.readFile(approval.targetFilePath, "utf8");
  const occurrences = countOccurrences(current, patch.beforeSnippet);
  if (occurrences !== 1) {
    approval.status = "cancelled";
    session.status = "failed";
    session.updatedAt = nowIso();
    persistSessions("resume-safe-apply-failed");
    return {
      session,
      applied: false,
      message: "Safe apply failed: beforeSnippet must match exactly once.",
      verificationResult: null,
      browserVerificationResult: null,
      unifiedVerification: session.latestResult?.unifiedVerification ?? buildUnifiedVerificationResult({
        policyDecision: session.latestResult?.verificationPolicy ?? resolveVerificationPolicy({
          profile: resolveWorkflowProfile({
            classification: session.latestResult?.classification ?? {
              workflow: session.selectedWorkflowProfile ?? "investigation",
              confidence: 0.5,
              rationale: "Fallback classification."
            }
          }),
          task: session.task,
          verificationCommand: input.verificationCommand ?? session.defaultVerificationCommand,
          browserVerification: input.browserVerification ?? session.defaultBrowserVerification
        }),
        terminalVerification: null,
        browserVerification: null
      })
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
  const classificationForResume = session.latestResult?.classification ?? {
    workflow: session.selectedWorkflowProfile ?? "investigation",
    confidence: 0.5,
    rationale: "Fallback classification."
  };
  const { workflowProfile, verificationPolicy } = resolveSessionPolicy(session, {
    classification: classificationForResume,
    verificationCommand,
    browserVerification
  });

  let verificationResult: VerificationResult | null = null;
  let browserVerificationResult: BrowserVerificationResult | null = null;

  if (!verificationCommand || verificationPolicy.terminal === "skipped") {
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

  if (browserVerification?.url && verificationPolicy.browser !== "skipped") {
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
        workflowProfile,
        verificationPolicy,
        verificationResult,
        browserVerificationResult,
        unifiedVerification: buildUnifiedVerificationResult({
          policyDecision: verificationPolicy,
          terminalVerification: verificationResult,
          browserVerification: browserVerificationResult
        }),
        toolGovernorAudit: session.governor.getAuditRecords()
      }
    : null;
  persistSessions("resume-session-applied");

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
    browserVerificationResult,
    unifiedVerification: session.latestResult?.unifiedVerification ?? buildUnifiedVerificationResult({
      policyDecision: verificationPolicy,
      terminalVerification: verificationResult,
      browserVerification: browserVerificationResult
    })
  };
}
