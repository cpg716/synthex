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
  ContextTrace,
  ControlModelDecisionSummary,
  ControlModelPatchEscalationDecision,
  ControlModelRefinementDecision,
  ControlModelRetryStrategy,
  ControlModelTaskClassification,
  ExecutionTrace,
  FilePatchPreviewEntry,
  PatchRePreviewResult,
  PatchRemediationApplyOutcome,
  PatchRemediationApprovalState,
  PatchRemediationVerification,
  PatchRemediationVerificationHints,
  PatchRemediationSummary,
  PatchPreview,
  PatchApplyResult,
  TaskPlan,
  ToolGovernorDecisionTrace,
  UnifiedVerificationResult,
  VerificationPolicyDecision,
  VerificationResult,
  WorkflowKind,
  WorkflowProfile
} from "@synthex/shared";
import { chooseRetryStrategy, decidePatchEscalation, recommendRefinement } from "@synthex/control-model";
import { ToolGovernor } from "@synthex/tool-governor";
import { runBrowserVerification, runVerificationCommand } from "@synthex/tools";
import { z } from "zod";
import {
  resolveVerificationPolicy,
  resolveWorkflowProfile
} from "./workflow-policy.js";
import { buildUnifiedVerificationResult } from "./verification-policy.js";
import { buildVerificationAwareRefinementInput } from "./refinement-inputs.js";
import { deriveRemediationVerificationSelection } from "./remediation-verification-hints.js";

export type SessionStatus = "active" | "awaiting_approval" | "ready_to_resume" | "applied" | "denied" | "failed";
export type ApprovalDecision = "approve" | "deny" | "cancel";
export type ApprovalStatus = "pending" | "approved" | "denied" | "cancelled" | "applied";
export type SessionEventType =
  | "session_created"
  | "task_planned"
  | "patch_preview_generated"
  | "refinement_decided"
  | "refinement_input_selected"
  | "refinement_attempted"
  | "patch_escalation_decided"
  | "approval_requested"
  | "approval_decided"
  | "session_resumed"
  | "patch_applied"
  | "remediation_suggested"
  | "repreview_generated"
  | "remediation_apply_started"
  | "remediation_verification_hint_selected"
  | "terminal_verification_run"
  | "browser_verification_run"
  | "verification_result_aggregated"
  | "recovery_loaded"
  | "runtime_error";
export type SessionAttemptStatus =
  | "planned"
  | "awaiting_approval"
  | "ready_to_resume"
  | "preview_only"
  | "applied"
  | "blocked"
  | "failed";

const MAX_TIMELINE_EVENTS = 120;
const MAX_ATTEMPTS = 20;
const RECENT_TIMELINE_EVENTS = 20;
const RECENT_ATTEMPTS = 8;
const MAX_SUMMARY_LENGTH = 220;
const MAX_PAYLOAD_STRING_LENGTH = 140;
const MAX_PAYLOAD_KEYS = 8;
const MAX_REASON_LENGTH = 160;
const SESSION_STORE_VERSION = 8;
const MIN_APPLY_CONFIDENCE = 0.5;

export interface PendingApproval {
  id: string;
  action: "write_file" | "write_file_remediation";
  scope: "session_patch" | "remediation_file";
  governorActionKey?: string;
  status: ApprovalStatus;
  reason: string;
  traceId: string;
  targetFilePath: string;
  targetFilePaths: string[];
  patchFileCount: number;
  patchPreview: PatchPreview;
  remediationFilePath?: string;
  createdAt: string;
  decidedAt?: string;
}

export interface SessionTimelineEvent {
  id: string;
  sessionId: string;
  timestamp: string;
  type: SessionEventType;
  summary: string;
  payload: Record<string, string | number | boolean | null>;
  traceIds: string[];
  attemptNumber?: number;
  source: "session-history-v1";
}

export interface SessionAttemptRecord {
  id: string;
  sessionId: string;
  attemptNumber: number;
  trigger: string;
  reason: string;
  status: SessionAttemptStatus;
  outcome: string;
  startedAt: string;
  updatedAt: string;
  completedAt?: string;
  eventIds: string[];
  traceIds: string[];
  refinementAttempted?: boolean;
  refinementSummary?: string;
  refinementInputSummary?: string;
  escalationSummary?: string;
  remediationSummary?: string;
  rePreviewSummary?: string;
  remediationVerificationHintSummary?: string;
  remediationVerificationSummary?: string;
  blockedReason?: string;
}

export interface SessionRecentHistory {
  timeline: SessionTimelineEvent[];
  attempts: SessionAttemptRecord[];
}

export interface SessionHistorySnapshot extends SessionRecentHistory {
  sessionId: string;
  sessionStatus: SessionStatus;
}

export interface SessionResultSnapshot {
  classification: ControlModelTaskClassification;
  controlModel: ControlModelDecisionSummary;
  workflowProfile: WorkflowProfile;
  verificationPolicy: VerificationPolicyDecision;
  promptShape: unknown;
  plan: TaskPlan;
  patchPreview: PatchPreview | null;
  patchApplyResult: PatchApplyResult | null;
  remediation: PatchRemediationSummary | null;
  rePreviewResult: PatchRePreviewResult | null;
  verificationResult: VerificationResult | null;
  browserVerificationResult: BrowserVerificationResult | null;
  unifiedVerification: UnifiedVerificationResult;
  executionTrace: ExecutionTrace | null;
  contextTrace: ContextTrace | null;
  toolGovernorAudit: unknown[];
  recentHistory: SessionRecentHistory;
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
  timeline: SessionTimelineEvent[];
  attempts: SessionAttemptRecord[];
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
  controlModel: ControlModelDecisionSummary;
  workflowProfileOverride?: WorkflowKind;
  promptShape: unknown;
  plan: TaskPlan;
  patchPreview: PatchPreview | null;
  patchApplyResult?: PatchApplyResult | null;
  remediation?: PatchRemediationSummary | null;
  rePreviewResult?: PatchRePreviewResult | null;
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
  summary: z.string().optional(),
  fileCount: z.number().optional(),
  totalLineDelta: z.number().optional(),
  filePatches: z.array(z.object({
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
  })).optional(),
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
  action: z.enum(["write_file", "write_file_remediation"]),
  scope: z.enum(["session_patch", "remediation_file"]).optional().default("session_patch"),
  governorActionKey: z.string().optional(),
  status: z.enum(["pending", "approved", "denied", "cancelled", "applied"]),
  reason: z.string(),
  traceId: z.string(),
  targetFilePath: z.string(),
  targetFilePaths: z.array(z.string()).optional().default([]),
  patchFileCount: z.number().optional().default(1),
  patchPreview: patchPreviewSchema,
  remediationFilePath: z.string().optional(),
  createdAt: z.string(),
  decidedAt: z.string().optional()
});

const patchApplyResultSchema = z.object({
  filesAttempted: z.array(z.string()),
  filesApplied: z.array(z.string()),
  filesSkipped: z.array(z.string()),
  conflicts: z.array(z.object({
    filePath: z.string(),
    kind: z.enum(["outside_repo", "invalid_anchor", "missing_anchor", "ambiguous_anchor", "duplicate_target", "read_failed", "write_failed", "low_confidence"]),
    reason: z.string()
  })),
  results: z.array(z.object({
    filePath: z.string(),
    status: z.enum(["applied", "skipped", "conflict"]),
    matchCount: z.number().nullable(),
    reason: z.string(),
    confidence: z.number(),
    conflictKind: z.enum(["outside_repo", "invalid_anchor", "missing_anchor", "ambiguous_anchor", "duplicate_target", "read_failed", "write_failed", "low_confidence"]).optional()
  })),
  summary: z.string(),
  partial: z.boolean(),
  traceId: z.string(),
  source: z.literal("patch-apply-v1")
});

const patchRemediationVerificationHintsSchema = z.object({
  filePath: z.string(),
  fileLanguage: z.string(),
  workspaceScope: z.string().nullable(),
  suggestedModes: z.array(z.enum(["terminal", "browser"])),
  uiVerificationPreference: z.enum(["browser_preferred", "terminal_preferred", "not_suggested"]),
  likelyTestCommand: z.string().nullable(),
  likelyLintCommand: z.string().nullable(),
  likelyTypecheckCommand: z.string().nullable(),
  selectedTerminalCommand: z.string().nullable(),
  relatedFiles: z.array(z.string()),
  confidence: z.number(),
  summary: z.string(),
  rationale: z.array(z.string()),
  source: z.literal("patch-remediation-verification-hints-v1")
});

const patchRemediationSummarySchema = z.object({
  filesApplied: z.array(z.string()),
  unresolvedFiles: z.array(z.string()),
  summary: z.string(),
  remediationFiles: z.array(z.object({
    filePath: z.string(),
    conflictKind: z.enum(["outside_repo", "invalid_anchor", "missing_anchor", "ambiguous_anchor", "duplicate_target", "read_failed", "write_failed", "low_confidence"]).nullable(),
    refusalReason: z.string(),
    explanation: z.string(),
    suggestedNextStep: z.string(),
    rePreviewAllowed: z.boolean(),
    evidenceSummary: z.string().optional(),
    followUp: z.object({
      filePath: z.string(),
      sourcePatch: patchPreviewSchema.pick({
        filePath: true,
        beforeSnippet: true,
        afterSnippet: true,
        rationale: true,
        confidence: true,
        diffMetadata: true
      }).nullable(),
      approval: z.object({
        approvalId: z.string().nullable(),
        status: z.enum(["not_requested", "pending", "approved", "denied", "cancelled", "applied"]),
        allowed: z.boolean(),
        action: z.literal("write_file_remediation"),
        summary: z.string(),
        source: z.literal("patch-remediation-approval-v1")
      }),
      secondApplyAllowed: z.boolean(),
      applyOutcome: z.object({
        filePath: z.string(),
        status: z.enum(["applied", "skipped", "conflict", "blocked"]),
        summary: z.string(),
        reason: z.string(),
        confidence: z.number().nullable(),
        conflictKind: z.enum(["outside_repo", "invalid_anchor", "missing_anchor", "ambiguous_anchor", "duplicate_target", "read_failed", "write_failed", "low_confidence"]).optional(),
        traceId: z.string(),
        source: z.literal("patch-remediation-apply-v1")
      }).nullable(),
  verification: z.object({
        filePath: z.string(),
        selectedMode: z.enum(["terminal", "browser", "not_available"]).optional().default("not_available"),
        modesUsed: z.array(z.enum(["terminal", "browser"])),
        attempted: z.boolean(),
        status: z.enum(["pass", "fail", "partial", "blocked", "not_available"]),
        summary: z.string(),
        evidenceSummary: z.string().optional(),
        selectedVerificationHints: patchRemediationVerificationHintsSchema.nullable().optional().default(null),
        verificationHintSummary: z.string().optional(),
        selectionReason: z.string().optional(),
        resolved: z.boolean(),
        terminalCommand: z.string().optional(),
        terminalTraceId: z.string().nullable().optional(),
        browserUrl: z.string().nullable().optional(),
        browserTraceId: z.string().nullable().optional(),
        source: z.literal("patch-remediation-verification-v1")
      }).nullable().optional(),
      resolved: z.boolean().optional(),
      rationale: z.string()
    }).optional()
  })),
  rePreviewAvailable: z.boolean(),
  rePreviewReason: z.string().nullable(),
  source: z.literal("patch-remediation-v1")
});

const patchRePreviewResultSchema = z.object({
  targetFilePaths: z.array(z.string()),
  patchPreview: patchPreviewSchema,
  summary: z.string(),
  traceId: z.string(),
  source: z.literal("patch-repreview-v1")
});

const sessionTimelineEventSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  timestamp: z.string(),
  type: z.enum([
    "session_created",
    "task_planned",
    "patch_preview_generated",
    "refinement_decided",
    "refinement_input_selected",
    "refinement_attempted",
    "patch_escalation_decided",
    "approval_requested",
    "approval_decided",
    "session_resumed",
    "patch_applied",
    "remediation_suggested",
    "repreview_generated",
    "remediation_apply_started",
    "remediation_verification_hint_selected",
    "terminal_verification_run",
    "browser_verification_run",
    "verification_result_aggregated",
    "recovery_loaded",
    "runtime_error"
  ]),
  summary: z.string(),
  payload: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])),
  traceIds: z.array(z.string()),
  attemptNumber: z.number().int().positive().optional(),
  source: z.literal("session-history-v1")
});

const sessionAttemptRecordSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  attemptNumber: z.number().int().positive(),
  trigger: z.string(),
  reason: z.string(),
  status: z.enum(["planned", "awaiting_approval", "ready_to_resume", "preview_only", "applied", "blocked", "failed"]),
  outcome: z.string(),
  startedAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().optional(),
  eventIds: z.array(z.string()),
  traceIds: z.array(z.string()),
  refinementAttempted: z.boolean().optional(),
  refinementSummary: z.string().optional(),
  refinementInputSummary: z.string().optional(),
  escalationSummary: z.string().optional(),
  remediationSummary: z.string().optional(),
  rePreviewSummary: z.string().optional(),
  remediationVerificationHintSummary: z.string().optional(),
  remediationVerificationSummary: z.string().optional(),
  blockedReason: z.string().optional()
});

const sessionResultSnapshotSchema = z.object({
  classification: z.object({
    workflow: z.enum(["bugfix", "refactor", "feature", "investigation", "test_fix", "review"]),
    confidence: z.number(),
    rationale: z.string()
  }),
  controlModel: z.unknown().optional(),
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
  patchApplyResult: patchApplyResultSchema.nullable().optional(),
  remediation: patchRemediationSummarySchema.nullable().optional(),
  rePreviewResult: patchRePreviewResultSchema.nullable().optional(),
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
  toolGovernorAudit: z.array(z.unknown()),
  recentHistory: z.object({
    timeline: z.array(sessionTimelineEventSchema).optional().default([]),
    attempts: z.array(sessionAttemptRecordSchema).optional().default([])
  }).optional()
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
  latestResult: sessionResultSnapshotSchema.nullable(),
  timeline: z.array(sessionTimelineEventSchema).catch([]),
  attempts: z.array(sessionAttemptRecordSchema).catch([])
});

const persistedStoreSchema = z.object({
  version: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7), z.literal(8)]),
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

function createEventId(): string {
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createAttemptId(): string {
  return `attempt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function compactPath(filePath: string): string {
  return path.basename(filePath) || filePath;
}

function uniqueStrings(values: Array<string | undefined | null>): string[] {
  return Array.from(
    new Set(
      values
        .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
        .map((value) => value.trim())
    )
  );
}

function summarizeVerificationOutput(result: VerificationResult): string {
  const bits = [
    result.summary,
    result.stderr.trim(),
    result.stdout.trim()
  ].filter(Boolean);
  return truncateText(bits.join(" | "), MAX_SUMMARY_LENGTH);
}

function summarizeBrowserVerification(result: BrowserVerificationResult): string {
  const bits = [
    result.pageStateSummary,
    result.error ?? "",
    result.title ? `title=${result.title}` : "",
    result.status !== null ? `status=${result.status}` : ""
  ].filter(Boolean);
  return truncateText(bits.join(" | "), MAX_SUMMARY_LENGTH);
}

function getGovernorActionKey(approval: Pick<PendingApproval, "action" | "governorActionKey">): string {
  return approval.governorActionKey || approval.action;
}

function compactPayload(payload: Record<string, unknown> | undefined): Record<string, string | number | boolean | null> {
  if (!payload) {
    return {};
  }

  const entries = Object.entries(payload)
    .filter(([, value]) => value !== undefined)
    .slice(0, MAX_PAYLOAD_KEYS)
    .map(([key, value]) => {
      if (value === null || typeof value === "number" || typeof value === "boolean") {
        return [key, value] as const;
      }

      if (Array.isArray(value)) {
        return [key, truncateText(value.filter(Boolean).join(", "), MAX_PAYLOAD_STRING_LENGTH)] as const;
      }

      if (typeof value === "object") {
        return [key, truncateText(JSON.stringify(value), MAX_PAYLOAD_STRING_LENGTH)] as const;
      }

      return [key, truncateText(String(value), MAX_PAYLOAD_STRING_LENGTH)] as const;
    });

  return Object.fromEntries(entries);
}

function getRecentHistory(session: TaskSessionRecord): SessionRecentHistory {
  return {
    timeline: session.timeline.slice(-RECENT_TIMELINE_EVENTS),
    attempts: session.attempts.slice(-RECENT_ATTEMPTS)
  };
}

function syncLatestResultRecentHistory(session: TaskSessionRecord): void {
  if (!session.latestResult) {
    return;
  }
  session.latestResult = {
    ...session.latestResult,
    recentHistory: getRecentHistory(session)
  };
}

function updateLatestRetryStrategy(
  session: TaskSessionRecord,
  retryStrategy: ControlModelRetryStrategy | null
): void {
  if (!session.latestResult?.controlModel || !retryStrategy) {
    return;
  }
  session.latestResult = {
    ...session.latestResult,
    controlModel: {
      ...session.latestResult.controlModel,
      retryStrategy
    }
  };
  session.latestResult.executionTrace?.controlModelDecisions.push({
    stage: "retry_strategy",
    selectedWorkflow: session.latestResult.workflowProfile.name,
    summary: retryStrategy.summary,
    rationale: [retryStrategy.rationale],
    nextStep: retryStrategy.nextStep
  });
}

function updateLatestRefinementDecision(
  session: TaskSessionRecord,
  refinementDecision: ControlModelRefinementDecision | null
): void {
  if (!session.latestResult?.controlModel || !refinementDecision) {
    return;
  }
  session.latestResult = {
    ...session.latestResult,
    controlModel: {
      ...session.latestResult.controlModel,
      refinementDecision
    }
  };
  const existingDecision = session.latestResult.executionTrace?.controlModelDecisions.some(
    (decision) => decision.stage === "refinement_decision" && decision.summary === refinementDecision.summary
  );
  if (!existingDecision) {
    session.latestResult.executionTrace?.controlModelDecisions.push({
      stage: "refinement_decision",
      selectedWorkflow: session.latestResult.workflowProfile.name,
      summary: refinementDecision.summary,
      rationale: [refinementDecision.rationale],
      nextStep: refinementDecision.nextStep
    });
  }
  if (session.latestResult.contextTrace) {
    session.latestResult.contextTrace.refinementDecision = refinementDecision;
  }
}

function updateLatestEscalationDecision(
  session: TaskSessionRecord,
  escalationDecision: ControlModelPatchEscalationDecision | null
): void {
  if (!session.latestResult?.controlModel || !escalationDecision) {
    return;
  }
  session.latestResult = {
    ...session.latestResult,
    controlModel: {
      ...session.latestResult.controlModel,
      escalationDecision
    }
  };
  const existingDecision = session.latestResult.executionTrace?.controlModelDecisions.some(
    (decision) => decision.stage === "patch_escalation" && decision.summary === escalationDecision.summary
  );
  if (!existingDecision) {
    session.latestResult.executionTrace?.controlModelDecisions.push({
      stage: "patch_escalation",
      selectedWorkflow: session.latestResult.workflowProfile.name,
      summary: escalationDecision.summary,
      rationale: [escalationDecision.reason]
    });
  }
  if (session.latestResult.contextTrace) {
    session.latestResult.contextTrace.escalationDecision = escalationDecision;
  }
}

function updateLatestTargetedRefinement(
  session: TaskSessionRecord,
  targetedRefinement: ControlModelDecisionSummary["targetedRefinement"] | null
): void {
  if (!session.latestResult?.controlModel) {
    return;
  }
  session.latestResult = {
    ...session.latestResult,
    controlModel: {
      ...session.latestResult.controlModel,
      targetedRefinement
    }
  };
  if (session.latestResult.executionTrace) {
    session.latestResult.executionTrace.targetedRefinement = targetedRefinement;
    const existingDecision = session.latestResult.executionTrace.controlModelDecisions.some(
      (decision) => decision.stage === "targeted_refinement" && decision.summary === targetedRefinement?.refinementInputSummary
    );
    if (targetedRefinement && !existingDecision) {
      session.latestResult.executionTrace.controlModelDecisions.push({
        stage: "targeted_refinement",
        selectedWorkflow: session.latestResult.workflowProfile.name,
        summary: targetedRefinement.refinementInputSummary,
        rationale: [
          targetedRefinement.refinementContextSummary,
          ...targetedRefinement.selectedVerificationSignals.slice(0, 2)
        ]
      });
    }
    const existingLocalizationDecision = session.latestResult.executionTrace.controlModelDecisions.some(
      (decision) => decision.stage === "precision_localization" && decision.summary === targetedRefinement?.localizationSummary
    );
    if (targetedRefinement?.localizedTargets.length && !existingLocalizationDecision) {
      session.latestResult.executionTrace.controlModelDecisions.push({
        stage: "precision_localization",
        selectedWorkflow: session.latestResult.workflowProfile.name,
        summary: targetedRefinement.localizationSummary,
        rationale: targetedRefinement.localizedTargets.slice(0, 2).map((target) => target.summary)
      });
    }
  }
  if (session.latestResult.contextTrace) {
    session.latestResult.contextTrace.targetedRefinement = targetedRefinement;
  }
}

function updateLatestPatchApplyResult(
  session: TaskSessionRecord,
  patchApplyResult: PatchApplyResult | null
): void {
  if (!session.latestResult) {
    return;
  }
  session.latestResult = {
    ...session.latestResult,
    patchApplyResult
  };
}

function updateLatestRemediation(
  session: TaskSessionRecord,
  remediation: PatchRemediationSummary | null
): void {
  if (!session.latestResult) {
    return;
  }
  session.latestResult = {
    ...session.latestResult,
    remediation
  };
  if (session.latestResult.contextTrace) {
    session.latestResult.contextTrace.remediationSummary = remediation?.summary ?? null;
  }
}

function updateLatestRePreviewResult(
  session: TaskSessionRecord,
  rePreviewResult: PatchRePreviewResult | null
): void {
  if (!session.latestResult) {
    return;
  }
  session.latestResult = {
    ...session.latestResult,
    rePreviewResult
  };
  if (session.latestResult.contextTrace) {
    session.latestResult.contextTrace.rePreviewSummary = rePreviewResult?.summary ?? null;
  }
}

function getRemediationPatchEntry(
  rePreviewResult: PatchRePreviewResult | null | undefined,
  filePath: string
): FilePatchPreviewEntry | null {
  const patchPreview = rePreviewResult?.patchPreview;
  if (!patchPreview) {
    return null;
  }
  const entries = getPatchEntries(patchPreview);
  return entries.find((entry) => entry.filePath === filePath) ?? null;
}

function getRemediationApprovalForFile(
  pendingApprovals: PendingApproval[],
  filePath: string
): PendingApproval | null {
  const matches = pendingApprovals.filter(
    (approval) => approval.scope === "remediation_file" && approval.remediationFilePath === filePath
  );
  return matches.at(-1) ?? null;
}

function describeRemediationApprovalState(input: {
  approval: PendingApproval | null;
  hasSourcePatch: boolean;
  applyOutcome: PatchRemediationApplyOutcome | null;
}): PatchRemediationApprovalState {
  if (!input.hasSourcePatch) {
    return {
      approvalId: null,
      status: "not_requested",
      allowed: false,
      action: "write_file_remediation",
      summary: "Focused re-preview patch is not available for this file.",
      source: "patch-remediation-approval-v1"
    };
  }

  if (input.applyOutcome?.status === "applied") {
    return {
      approvalId: input.approval?.id ?? null,
      status: "applied",
      allowed: false,
      action: "write_file_remediation",
      summary: "Focused remediation patch already applied for this file.",
      source: "patch-remediation-approval-v1"
    };
  }

  if (!input.approval) {
    return {
      approvalId: null,
      status: "not_requested",
      allowed: true,
      action: "write_file_remediation",
      summary: "A file-scoped approval can be requested for this focused re-preview patch.",
      source: "patch-remediation-approval-v1"
    };
  }

  const summaryByStatus: Record<ApprovalStatus, string> = {
    pending: "Awaiting approval for the focused remediation patch.",
    approved: "Focused remediation patch approved and ready for a file-scoped apply.",
    denied: "Focused remediation patch approval was denied for this file.",
    cancelled: "Focused remediation patch approval was cancelled for this file.",
    applied: "Focused remediation patch already applied for this file."
  };

  return {
    approvalId: input.approval.id,
    status: input.approval.status,
    allowed: input.approval.status === "pending" || input.approval.status === "approved",
    action: "write_file_remediation",
    summary: summaryByStatus[input.approval.status],
    source: "patch-remediation-approval-v1"
  };
}

function describeRemediationConflict(conflictKind: PatchApplyResult["conflicts"][number]["kind"] | null): {
  explanation: string;
  nextStep: string;
  rePreviewAllowed: boolean;
} {
  switch (conflictKind) {
    case "missing_anchor":
      return {
        explanation: "The preview anchor no longer matches the file on disk, so apply was refused safely.",
        nextStep: "Generate a focused re-preview against the current file contents before applying again.",
        rePreviewAllowed: true
      };
    case "ambiguous_anchor":
      return {
        explanation: "The preview anchor matched more than once, so apply could not safely choose a target range.",
        nextStep: "Generate a focused re-preview with a more specific snippet for this file.",
        rePreviewAllowed: true
      };
    case "low_confidence":
      return {
        explanation: "The proposed file patch did not meet the safe apply confidence threshold.",
        nextStep: "Re-preview this file with tighter context and a clearer bounded change.",
        rePreviewAllowed: true
      };
    case "duplicate_target":
      return {
        explanation: "The same file appeared more than once in the multi-file preview, so the duplicate entry was refused.",
        nextStep: "Re-preview the unresolved file subset so only one patch entry is produced per file.",
        rePreviewAllowed: true
      };
    case "invalid_anchor":
      return {
        explanation: "The proposed before-snippet was not valid enough to use as a safe apply anchor.",
        nextStep: "Re-preview this file with a clearer matching snippet before trying again.",
        rePreviewAllowed: true
      };
    case "read_failed":
      return {
        explanation: "The file could not be read during apply, so the change was skipped safely.",
        nextStep: "Restore file readability, then generate a focused re-preview for the unresolved file.",
        rePreviewAllowed: true
      };
    case "write_failed":
      return {
        explanation: "The file could not be written after a safe match, so Synthex stopped before corrupting it.",
        nextStep: "Resolve the write issue, then generate a focused re-preview for the unresolved file.",
        rePreviewAllowed: true
      };
    case "outside_repo":
      return {
        explanation: "The proposed target path falls outside the repo boundary and is blocked by policy.",
        nextStep: "Keep the change scoped to repo files before trying again.",
        rePreviewAllowed: false
      };
    default:
      return {
        explanation: "The file was refused safely and still needs attention before another apply attempt.",
        nextStep: "Use a focused re-preview for the unresolved file if the change still looks valid.",
        rePreviewAllowed: true
      };
  }
}

function buildPatchRemediationSummary(input: {
  patchApplyResult: PatchApplyResult | null;
  patchPreview: PatchPreview | null;
  rePreviewResult?: PatchRePreviewResult | null;
  pendingApprovals?: PendingApproval[];
  previousRemediation?: PatchRemediationSummary | null;
}): PatchRemediationSummary | null {
  if (!input.patchApplyResult) {
    return null;
  }

  const baseUnresolvedResults = input.patchApplyResult.results.filter((item) => item.status !== "applied");
  if (baseUnresolvedResults.length === 0) {
    return null;
  }

  const patchEntries = getPatchEntries(input.patchPreview);
  const patchEntriesByFile = new Map(patchEntries.map((entry) => [entry.filePath, entry] as const));
  const priorByFile = new Map(
    (input.previousRemediation?.remediationFiles ?? []).map((item) => [item.filePath, item] as const)
  );
  const remediationFiles = baseUnresolvedResults.map((result) => {
    const entry = patchEntriesByFile.get(result.filePath);
    const details = describeRemediationConflict(result.conflictKind ?? null);
    const prior = priorByFile.get(result.filePath);
    const sourcePatch = getRemediationPatchEntry(input.rePreviewResult, result.filePath) ?? prior?.followUp?.sourcePatch ?? null;
    const applyOutcome = prior?.followUp?.applyOutcome ?? null;
    const verification = prior?.followUp?.verification ?? null;
    const approval = getRemediationApprovalForFile(input.pendingApprovals ?? [], result.filePath);
    const approvalState = describeRemediationApprovalState({
      approval,
      hasSourcePatch: Boolean(sourcePatch),
      applyOutcome
    });
    const secondApplyAllowed = approvalState.status === "approved" && applyOutcome === null && sourcePatch !== null;
    const resolved = applyOutcome?.status === "applied" && (verification?.resolved ?? false);
    const evidenceBits = [
      result.matchCount !== null ? `anchor matches=${result.matchCount}` : null,
      entry ? `preview confidence=${entry.confidence.toFixed(2)}` : null,
      entry?.rationale ? `preview rationale=${truncateText(entry.rationale, 80)}` : null,
      sourcePatch ? `focused preview confidence=${sourcePatch.confidence.toFixed(2)}` : null,
      applyOutcome ? `second apply=${applyOutcome.status}` : null,
      verification ? `focused verification=${verification.status}` : null
    ].filter(Boolean);
    const suggestedNextStep = resolved
      ? "No further remediation is needed for this file."
      : applyOutcome?.status === "applied" && verification?.status === "fail"
        ? "Focused re-verification failed, so this file still needs attention before another bounded remediation step."
      : applyOutcome?.status === "applied" && verification?.status === "partial"
        ? "Focused re-verification was only partially conclusive; review the bounded evidence before proceeding."
      : applyOutcome?.status === "applied" && verification?.status === "blocked"
        ? "Focused re-verification was blocked by policy, so Synthex stopped without broadening scope."
      : !sourcePatch
        ? details.nextStep
        : secondApplyAllowed
          ? "Apply the approved focused re-preview patch for this file."
          : approvalState.status === "pending"
            ? "Wait for the file-scoped approval decision before applying this focused patch."
            : approvalState.status === "denied"
              ? "Per-file approval was denied, so Synthex stopped without widening scope."
              : approvalState.status === "cancelled"
                ? "Request a new file-scoped approval only if this focused patch should still be applied."
                : "Request file-scoped approval for this focused re-preview patch.";
    const rationale = resolved
      ? "A focused remediation patch was applied safely for this unresolved file."
      : applyOutcome?.status === "applied" && verification
        ? verification.status === "not_available"
          ? "The focused remediation patch was applied safely and no safe file-scoped verification path was available."
          : `The focused remediation patch was applied, but bounded re-verification finished as ${verification.status}.`
      : secondApplyAllowed
        ? "This file has an approved focused patch and can be applied without reopening the original patch set."
        : approvalState.status === "pending"
          ? "This file now has a focused remediation patch, but Synthex is waiting for a file-scoped approval."
          : sourcePatch
            ? "A focused remediation patch exists for this file, but it remains separately governed."
            : "No focused remediation patch is available for this unresolved file yet.";

    return {
      filePath: result.filePath,
      conflictKind: result.conflictKind ?? null,
      refusalReason: result.reason,
      explanation: applyOutcome?.status === "applied"
        ? resolved
          ? "The unresolved file was completed through the focused remediation apply path."
          : "The focused remediation patch applied, but bounded re-verification did not fully resolve the file."
        : details.explanation,
      suggestedNextStep,
      rePreviewAllowed: !input.rePreviewResult && details.rePreviewAllowed,
      evidenceSummary: evidenceBits.length > 0 ? truncateText(evidenceBits.join("; "), MAX_SUMMARY_LENGTH) : undefined,
      followUp: {
        filePath: result.filePath,
        sourcePatch,
        approval: approvalState,
        secondApplyAllowed,
        applyOutcome,
        verification,
        resolved,
        rationale: truncateText(rationale, MAX_SUMMARY_LENGTH)
      }
    };
  });

  const resolvedRemediationFiles = remediationFiles
    .filter((item) => item.followUp.resolved)
    .map((item) => item.filePath);
  const unresolvedFiles = remediationFiles
    .filter((item) => !item.followUp.resolved)
    .map((item) => item.filePath);
  const rePreviewAvailable = !input.rePreviewResult && remediationFiles.some((item) => item.rePreviewAllowed);
  const summary = unresolvedFiles.length === 0
    ? "All previously unresolved files are now applied."
    : unresolvedFiles.length === 1
      ? `${compactPath(unresolvedFiles[0]!)} still needs attention after safe apply.`
      : `${unresolvedFiles.length} files still need attention after safe apply.`;

  return {
    filesApplied: uniqueStrings([...input.patchApplyResult.filesApplied, ...resolvedRemediationFiles]),
    unresolvedFiles,
    summary,
    remediationFiles,
    rePreviewAvailable,
    rePreviewReason: unresolvedFiles.length === 0
      ? "All unresolved remediation files have been completed."
      : input.rePreviewResult
        ? "Focused re-preview already generated for the unresolved files."
      : rePreviewAvailable
        ? "Focused re-preview is available for unresolved files."
        : "Focused re-preview is not available for the unresolved files.",
    source: "patch-remediation-v1"
  };
}

function buildRefinementAndEscalationForStop(session: TaskSessionRecord, input: {
  workflow: WorkflowKind;
  reasonKind: ControlModelRefinementDecision["reasonKind"];
  unifiedVerification?: UnifiedVerificationResult | null;
}): {
  refinementDecision: ControlModelRefinementDecision;
  escalationDecision: ControlModelPatchEscalationDecision;
} {
  const refinementDecision = recommendRefinement({
    workflow: input.workflow,
    reasonKind: input.reasonKind,
    hasExistingRefinementPass: true
  });
  const escalationDecision = decidePatchEscalation({
    workflow: input.workflow,
    applyMode: session.latestResult?.workflowProfile.applyMode ?? "approval_gated",
    patchConfidence: session.latestResult?.patchPreview?.confidence ?? null,
    unifiedVerification: input.unifiedVerification ?? session.latestResult?.unifiedVerification ?? null,
    refinementDecision
  });
  return { refinementDecision, escalationDecision };
}

async function runFileScopedRemediationVerification(input: {
  session: TaskSessionRecord;
  filePath: string;
  approval: PendingApproval;
  attemptNumber: number;
}): Promise<PatchRemediationVerification> {
  const selection = await deriveRemediationVerificationSelection({
    repoPath: input.session.repoPath,
    filePath: input.filePath,
    defaultVerificationCommand: input.session.defaultVerificationCommand,
    defaultBrowserVerification: input.session.defaultBrowserVerification ?? null
  });
  const terminalCommand = selection.terminalCommand;
  const browserInput = selection.browserInput;
  const selectedVerificationHints = selection.selectedVerificationHints;
  const verificationHintSummary = selectedVerificationHints.summary;
  const selectionReason = selection.selectionReason;
  const selectedMode: "terminal" | "browser" | "not_available" = browserInput
    ? "browser"
    : terminalCommand
      ? "terminal"
      : "not_available";
  const modesUsed: Array<"terminal" | "browser"> = [];
  let terminalTraceId: string | null = null;
  let browserTraceId: string | null = null;
  let terminalResult: VerificationResult | null = null;
  let browserResult: BrowserVerificationResult | null = null;
  let blocked = false;

  recordTimelineEvent(input.session, {
    type: "remediation_verification_hint_selected",
    summary: verificationHintSummary,
      payload: {
        filePath: input.filePath,
        primaryMode: selectedMode,
        suggestedModes: selectedVerificationHints.suggestedModes.join(", ") || "none",
        workspaceScope: selectedVerificationHints.workspaceScope ?? null,
        confidence: Number(selectedVerificationHints.confidence.toFixed(2))
    },
    traceIds: [input.approval.traceId],
    attemptNumber: input.attemptNumber
  });

  if (!terminalCommand && !browserInput) {
    return {
      filePath: input.filePath,
      selectedMode,
      modesUsed: [],
      attempted: false,
      status: "not_available",
      summary: `No safe file-scoped verification path is configured for ${compactPath(input.filePath)}.`,
      evidenceSummary: selectionReason,
      selectedVerificationHints,
      verificationHintSummary,
      selectionReason,
      resolved: true,
      terminalCommand: undefined,
      terminalTraceId: null,
      browserUrl: null,
      browserTraceId: null,
      source: "patch-remediation-verification-v1"
    };
  }

  if (selectedMode === "terminal" && terminalCommand) {
    terminalTraceId = `${input.approval.traceId}-remediation-verify-terminal`;
    const decision = input.session.governor.evaluateAction({
      traceId: terminalTraceId,
      sessionId: input.session.id,
      action: "run_verification_command"
    });
    input.session.latestResult?.executionTrace?.toolDecisions.push({
      traceId: decision.traceId,
      action: decision.action,
      risk: decision.risk,
      result: decision.result,
      reason: decision.reason
    });

    if (decision.result !== "auto-approved") {
      blocked = true;
      recordTimelineEvent(input.session, {
        type: "terminal_verification_run",
        summary: "Focused terminal verification blocked by policy.",
        payload: {
          scope: "remediation_file",
          filePath: input.filePath,
          command: terminalCommand,
          result: decision.result
        },
        traceIds: [decision.traceId],
        attemptNumber: input.attemptNumber
      });
    } else {
      modesUsed.push("terminal");
      const focusedTerminalTraceId = terminalTraceId;
      try {
        terminalResult = await runVerificationCommand({
          traceId: focusedTerminalTraceId!,
          cwd: input.session.repoPath,
          command: terminalCommand
        });
      } catch (error) {
        terminalResult = {
          command: terminalCommand,
          cwd: input.session.repoPath,
          stdout: "",
          stderr: error instanceof Error ? error.message : "Unknown verification error.",
          exitCode: null,
          timedOut: false,
          success: false,
          summary: "Focused verification command could not be executed safely.",
          trace: {
            traceId: focusedTerminalTraceId!,
            action: "run_verification_command",
            outputTruncated: false,
            durationMs: 0
          }
        };
      }
      recordTimelineEvent(input.session, {
        type: "terminal_verification_run",
        summary: terminalResult.success
          ? `Focused terminal verification passed for ${compactPath(input.filePath)}.`
          : `Focused terminal verification failed for ${compactPath(input.filePath)}.`,
        payload: {
          scope: "remediation_file",
          filePath: input.filePath,
          command: terminalCommand,
          success: terminalResult.success,
          exitCode: terminalResult.exitCode,
          timedOut: terminalResult.timedOut
        },
        traceIds: uniqueStrings([terminalTraceId]),
        attemptNumber: input.attemptNumber
      });
    }
  }

  if (selectedMode === "browser" && browserInput) {
    const browserTraceBase = `${input.approval.traceId}-remediation-browser`;
    const openDecision = input.session.governor.evaluateAction({
      traceId: `${browserTraceBase}-open`,
      sessionId: input.session.id,
      action: "open_page"
    });
    const inspectDecision = input.session.governor.evaluateAction({
      traceId: `${browserTraceBase}-inspect`,
      sessionId: input.session.id,
      action: "inspect_page"
    });
    const runDecision = input.session.governor.evaluateAction({
      traceId: `${browserTraceBase}-run`,
      sessionId: input.session.id,
      action: "run_browser_verification"
    });
    for (const item of [openDecision, inspectDecision, runDecision]) {
      input.session.latestResult?.executionTrace?.toolDecisions.push({
        traceId: item.traceId,
        action: item.action,
        risk: item.risk,
        result: item.result,
        reason: item.reason
      });
    }

    if (openDecision.result !== "auto-approved" || inspectDecision.result !== "auto-approved" || runDecision.result !== "auto-approved") {
      blocked = true;
      recordTimelineEvent(input.session, {
        type: "browser_verification_run",
        summary: "Focused browser verification blocked by policy.",
        payload: {
          scope: "remediation_file",
          filePath: input.filePath,
          url: browserInput.url,
          openResult: openDecision.result,
          inspectResult: inspectDecision.result,
          runResult: runDecision.result
        },
        traceIds: uniqueStrings([openDecision.traceId, inspectDecision.traceId, runDecision.traceId]),
        attemptNumber: input.attemptNumber
      });
    } else {
      modesUsed.push("browser");
      browserTraceId = runDecision.traceId;
      const focusedBrowserTraceId = browserTraceId;
      try {
        browserResult = await runBrowserVerification(focusedBrowserTraceId!, browserInput);
      } catch (error) {
        browserResult = {
          url: browserInput.url,
          finalUrl: browserInput.url,
          status: null,
          success: false,
          title: null,
          pageStateSummary: "Focused browser verification failed to execute.",
          pageState: {
            headings: [],
            links: [],
            textSnippet: ""
          },
          error: error instanceof Error ? error.message : "Unknown browser verification error.",
          trace: {
            traceId: focusedBrowserTraceId!,
            action: "run_browser_verification",
            outputTruncated: false,
            durationMs: 0
          }
        };
      }
      recordTimelineEvent(input.session, {
        type: "browser_verification_run",
        summary: browserResult.success
          ? `Focused browser verification passed for ${compactPath(input.filePath)}.`
          : `Focused browser verification failed for ${compactPath(input.filePath)}.`,
        payload: {
          scope: "remediation_file",
          filePath: input.filePath,
          url: browserInput.url,
          success: browserResult.success,
          status: browserResult.status
        },
        traceIds: uniqueStrings([browserTraceId]),
        attemptNumber: input.attemptNumber
      });
    }
  }

  const anyFail = Boolean((terminalResult && !terminalResult.success) || (browserResult && !browserResult.success));
  const attempted = modesUsed.length > 0;
  const status: PatchRemediationVerification["status"] = anyFail
    ? "fail"
    : attempted && blocked
      ? "partial"
      : attempted
        ? "pass"
        : blocked
          ? "blocked"
          : "not_available";
  const summary = status === "pass"
    ? `Focused re-verification passed for ${compactPath(input.filePath)}.`
    : status === "fail"
      ? `Focused re-verification failed for ${compactPath(input.filePath)}.`
      : status === "partial"
        ? `Focused re-verification was only partially completed for ${compactPath(input.filePath)}.`
      : status === "blocked"
        ? `Focused re-verification was blocked for ${compactPath(input.filePath)}.`
        : `No safe focused re-verification path was available for ${compactPath(input.filePath)}.`;
  const evidenceSummary = truncateText(
    [
      verificationHintSummary,
      selectionReason,
      terminalResult ? summarizeVerificationOutput(terminalResult) : null,
      browserResult ? summarizeBrowserVerification(browserResult) : null,
      blocked && !attempted ? "Verification was blocked by policy." : null
    ].filter(Boolean).join(" | "),
    MAX_SUMMARY_LENGTH
  );

  recordTimelineEvent(input.session, {
    type: "verification_result_aggregated",
    summary,
    payload: {
      scope: "remediation_file",
      filePath: input.filePath,
      overallStatus: status,
      modes: modesUsed.join(", ") || "none"
    },
    traceIds: uniqueStrings([
      terminalResult?.trace.traceId ?? terminalTraceId,
      browserResult?.trace.traceId ?? browserTraceId
    ]),
    attemptNumber: input.attemptNumber
  });

  return {
    filePath: input.filePath,
    selectedMode,
    modesUsed,
    attempted,
    status,
    summary,
    evidenceSummary: evidenceSummary || undefined,
    selectedVerificationHints,
    verificationHintSummary,
    selectionReason,
    resolved: status === "pass" || status === "not_available",
    terminalCommand: terminalCommand ?? undefined,
    terminalTraceId,
    browserUrl: browserInput?.url ?? null,
    browserTraceId,
    source: "patch-remediation-verification-v1"
  };
}

function pushBounded<T>(items: T[], next: T, maxItems: number): void {
  items.push(next);
  if (items.length > maxItems) {
    items.splice(0, items.length - maxItems);
  }
}

function getAttempt(session: TaskSessionRecord, attemptNumber: number | undefined): SessionAttemptRecord | null {
  if (!attemptNumber) {
    return null;
  }
  return session.attempts.find((attempt) => attempt.attemptNumber === attemptNumber) ?? null;
}

function findAttemptByTraceId(session: TaskSessionRecord, traceId: string): SessionAttemptRecord | null {
  return session.attempts.find((attempt) => attempt.traceIds.includes(traceId)) ?? null;
}

function createAttempt(session: TaskSessionRecord, input: {
  trigger: string;
  reason: string;
  traceIds?: string[];
}): SessionAttemptRecord {
  const attemptNumber = (session.attempts.at(-1)?.attemptNumber ?? 0) + 1;
  const timestamp = nowIso();
  const attempt: SessionAttemptRecord = {
    id: createAttemptId(),
    sessionId: session.id,
    attemptNumber,
    trigger: truncateText(input.trigger, 48),
    reason: truncateText(input.reason, MAX_REASON_LENGTH),
    status: "planned",
    outcome: "Attempt started.",
    startedAt: timestamp,
    updatedAt: timestamp,
    eventIds: [],
    traceIds: uniqueStrings(input.traceIds ?? [])
  };
  pushBounded(session.attempts, attempt, MAX_ATTEMPTS);
  return attempt;
}

function updateAttempt(
  session: TaskSessionRecord,
  attemptNumber: number | undefined,
  patch: Partial<
    Pick<
      SessionAttemptRecord,
      "status" | "outcome" | "completedAt" | "refinementAttempted" | "refinementSummary" | "refinementInputSummary" | "escalationSummary" | "remediationSummary" | "rePreviewSummary" | "remediationVerificationSummary" | "blockedReason"
      | "remediationVerificationHintSummary"
    >
  > & { traceIds?: string[] }
): void {
  const attempt = getAttempt(session, attemptNumber);
  if (!attempt) {
    return;
  }

  if (patch.status) {
    attempt.status = patch.status;
  }
  if (patch.outcome) {
    attempt.outcome = truncateText(patch.outcome, MAX_SUMMARY_LENGTH);
  }
  if (patch.traceIds?.length) {
    attempt.traceIds = uniqueStrings([...attempt.traceIds, ...patch.traceIds]);
  }
  if (typeof patch.refinementAttempted === "boolean") {
    attempt.refinementAttempted = patch.refinementAttempted;
  }
  if (patch.refinementSummary) {
    attempt.refinementSummary = truncateText(patch.refinementSummary, MAX_SUMMARY_LENGTH);
  }
  if (patch.refinementInputSummary) {
    attempt.refinementInputSummary = truncateText(patch.refinementInputSummary, MAX_SUMMARY_LENGTH);
  }
  if (patch.escalationSummary) {
    attempt.escalationSummary = truncateText(patch.escalationSummary, MAX_SUMMARY_LENGTH);
  }
  if (patch.remediationSummary) {
    attempt.remediationSummary = truncateText(patch.remediationSummary, MAX_SUMMARY_LENGTH);
  }
  if (patch.rePreviewSummary) {
    attempt.rePreviewSummary = truncateText(patch.rePreviewSummary, MAX_SUMMARY_LENGTH);
  }
  if (patch.remediationVerificationHintSummary) {
    attempt.remediationVerificationHintSummary = truncateText(patch.remediationVerificationHintSummary, MAX_SUMMARY_LENGTH);
  }
  if (patch.remediationVerificationSummary) {
    attempt.remediationVerificationSummary = truncateText(patch.remediationVerificationSummary, MAX_SUMMARY_LENGTH);
  }
  if (patch.blockedReason) {
    attempt.blockedReason = truncateText(patch.blockedReason, MAX_SUMMARY_LENGTH);
  }
  attempt.updatedAt = nowIso();
  if (patch.completedAt) {
    attempt.completedAt = patch.completedAt;
  }
}

function recordTimelineEvent(
  session: TaskSessionRecord,
  input: {
    type: SessionEventType;
    summary: string;
    payload?: Record<string, unknown>;
    traceIds?: string[];
    attemptNumber?: number;
    timestamp?: string;
  }
): SessionTimelineEvent {
  const event: SessionTimelineEvent = {
    id: createEventId(),
    sessionId: session.id,
    timestamp: input.timestamp ?? nowIso(),
    type: input.type,
    summary: truncateText(input.summary, MAX_SUMMARY_LENGTH),
    payload: compactPayload(input.payload),
    traceIds: uniqueStrings(input.traceIds ?? []),
    attemptNumber: input.attemptNumber,
    source: "session-history-v1"
  };

  pushBounded(session.timeline, event, MAX_TIMELINE_EVENTS);
  const attempt = getAttempt(session, input.attemptNumber);
  if (attempt) {
    attempt.eventIds = uniqueStrings([...attempt.eventIds, event.id]);
    attempt.traceIds = uniqueStrings([...attempt.traceIds, ...event.traceIds]);
    attempt.updatedAt = event.timestamp;
  }
  syncLatestResultRecentHistory(session);
  return event;
}

async function buildRuntimeErrorResponse(
  session: TaskSessionRecord,
  input: {
    message: string;
    reason: string;
    approval?: PendingApproval;
    attemptNumber?: number;
    traceIds?: string[];
    verificationPolicy?: VerificationPolicyDecision;
    retryReasonKind?: "insufficient_context" | "weak_patch_proposal" | "failed_verification";
    patchApplyResult?: PatchApplyResult | null;
  }
): Promise<{
  session: TaskSessionRecord;
  applied: boolean;
  message: string;
  verificationResult: VerificationResult | null;
  browserVerificationResult: BrowserVerificationResult | null;
  unifiedVerification: UnifiedVerificationResult;
}> {
  const timestamp = nowIso();
  session.status = "failed";
  if (input.approval && input.approval.status === "approved") {
    input.approval.status = "cancelled";
    input.approval.decidedAt = timestamp;
  }
  updateAttempt(session, input.attemptNumber, {
    status: "failed",
    outcome: input.reason,
    completedAt: timestamp,
    traceIds: input.traceIds
  });
  updateLatestPatchApplyResult(session, input.patchApplyResult ?? session.latestResult?.patchApplyResult ?? null);
  const remediation = buildPatchRemediationSummary({
    patchApplyResult: input.patchApplyResult ?? session.latestResult?.patchApplyResult ?? null,
    patchPreview: session.latestResult?.patchPreview ?? null,
    rePreviewResult: session.latestResult?.rePreviewResult ?? null,
    pendingApprovals: session.pendingApprovals,
    previousRemediation: session.latestResult?.remediation ?? null
  });
  updateLatestRemediation(session, remediation);
  recordTimelineEvent(session, {
    type: "runtime_error",
    summary: input.reason,
    payload: {
      status: session.status
    },
    traceIds: input.traceIds,
    attemptNumber: input.attemptNumber,
    timestamp
  });
  const workflow = session.latestResult?.workflowProfile.name ?? session.selectedWorkflowProfile ?? "investigation";
  const refinementReason: ControlModelRefinementDecision["reasonKind"] = input.retryReasonKind === "failed_verification"
    ? "terminal_verification_failed"
    : input.retryReasonKind === "weak_patch_proposal"
      ? "weak_patch_preview"
      : "parsing_instability";
  const refinementDecision = recommendRefinement({
    workflow,
    reasonKind: refinementReason,
    hasExistingRefinementPass: true
  });
  const escalationDecision = decidePatchEscalation({
    workflow,
    applyMode: session.latestResult?.workflowProfile.applyMode ?? "approval_gated",
    patchConfidence: session.latestResult?.patchPreview?.confidence ?? null,
    refinementDecision
  });
  const targetedRefinement = await buildVerificationAwareRefinementInput({
    workflow,
    repoPath: session.repoPath,
    entryFile: session.entryFile,
    reasonKind: refinementReason,
    unifiedVerification: session.latestResult?.unifiedVerification ?? null,
    verificationResult: session.latestResult?.verificationResult ?? null,
    browserVerificationResult: session.latestResult?.browserVerificationResult ?? null,
    executionTrace: session.latestResult?.executionTrace ?? null,
    contextTrace: session.latestResult?.contextTrace ?? null,
    timeline: session.timeline,
    attempts: session.attempts,
    toolGovernorAudit: session.governor.getAuditRecords(),
    patchPreview: session.latestResult?.patchPreview ?? null
  });
  updateLatestRefinementDecision(session, refinementDecision);
  updateLatestEscalationDecision(session, escalationDecision);
  updateLatestTargetedRefinement(session, targetedRefinement);
  updateAttempt(session, input.attemptNumber, {
    refinementInputSummary: targetedRefinement?.refinementInputSummary,
    remediationSummary: remediation?.summary
  });
  if (remediation) {
    recordTimelineEvent(session, {
      type: "remediation_suggested",
      summary: remediation.summary,
      payload: {
        unresolvedFiles: remediation.unresolvedFiles.length,
        rePreviewAvailable: remediation.rePreviewAvailable
      },
      traceIds: input.traceIds,
      attemptNumber: input.attemptNumber,
      timestamp
    });
    if (session.latestResult?.executionTrace) {
      session.latestResult.executionTrace.controlModelDecisions.push({
        stage: "partial_conflict_remediation",
        selectedWorkflow: workflow,
        summary: remediation.summary,
        rationale: remediation.remediationFiles.slice(0, 2).map((item) => item.suggestedNextStep)
      });
    }
  }
  updateLatestRetryStrategy(session, chooseRetryStrategy({
    workflow,
    reasonKind: input.retryReasonKind ?? "insufficient_context"
  }));
  session.updatedAt = timestamp;
  syncLatestResultRecentHistory(session);
  persistSessions("runtime-error");
  const unifiedVerification = session.latestResult?.unifiedVerification ?? buildUnifiedVerificationResult({
    policyDecision: input.verificationPolicy ?? session.latestResult?.verificationPolicy ?? resolveVerificationPolicy({
      profile: resolveWorkflowProfile({
        classification: session.latestResult?.classification ?? {
          workflow: session.selectedWorkflowProfile ?? "investigation",
          confidence: 0.5,
          rationale: "Fallback classification."
        }
      }),
      task: session.task,
      verificationCommand: session.defaultVerificationCommand,
      browserVerification: session.defaultBrowserVerification
    }),
    terminalVerification: session.latestResult?.verificationResult ?? null,
    browserVerification: session.latestResult?.browserVerificationResult ?? null
  });
  return {
    session,
    applied: false,
    message: input.message,
    verificationResult: null,
    browserVerificationResult: null,
    unifiedVerification
  };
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
    latestResult: session.latestResult,
    timeline: session.timeline,
    attempts: session.attempts
  };
}

function restoreSession(input: PersistedTaskSessionRecord): TaskSessionRecord {
  const governor = new ToolGovernor();
  const approvedActions = uniqueStrings(
    input.pendingApprovals
      .filter((approval) => approval.status === "approved" || approval.status === "applied")
      .map((approval) => approval.governorActionKey ?? approval.action)
  );
  for (const action of approvedActions) {
    governor.rememberApproval(input.id, action);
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
  const storedPromptShape = input.latestResult?.promptShape as Partial<ControlModelDecisionSummary["promptShape"]> | undefined;
  const recoveredPromptShape = storedPromptShape?.rewrittenTask
    ? {
        rewrittenTask: storedPromptShape.rewrittenTask,
        constraints: Array.isArray(storedPromptShape.constraints) ? storedPromptShape.constraints : [],
        likelyTargets: Array.isArray(storedPromptShape.likelyTargets) ? storedPromptShape.likelyTargets : [],
        suggestedTools: Array.isArray(storedPromptShape.suggestedTools) ? storedPromptShape.suggestedTools : []
      }
    : {
        rewrittenTask: input.task,
        constraints: [],
        likelyTargets: input.entryFile ? [input.entryFile] : [],
        suggestedTools: []
      };
  const recoveredContextTrace = (input.latestResult?.contextTrace ?? null) as Partial<ContextTrace> | null;
  const recoveredContextPruning = recoveredContextTrace?.contextPruning ?? null;
  const storedControlModel = (input.latestResult?.controlModel ?? null) as Partial<ControlModelDecisionSummary> | null;
  const recoveredControlModel: ControlModelDecisionSummary = {
    selectedWorkflow: storedControlModel?.selectedWorkflow ?? recoveredProfile.name,
    classification,
    promptShape: storedControlModel?.promptShape?.rewrittenTask ? storedControlModel.promptShape : recoveredPromptShape,
    contextPruning: storedControlModel?.contextPruning ?? recoveredContextPruning,
    autonomyHints: storedControlModel?.autonomyHints ?? {
      previewPreference: recoveredProfile.applyMode === "preview_only" ? "preview_first" : "approval_gated",
      preferRepoIntelligence: recoveredProfile.executionBudget.allowExtraFileRead,
      preferGrep: recoveredProfile.executionBudget.allowGrep,
      preferVerificationMode: input.defaultBrowserVerification?.url
        ? (input.defaultVerificationCommand ? "combined" : "browser_first")
        : (input.defaultVerificationCommand ? "terminal_first" : "minimal"),
      retryBias: recoveredProfile.applyMode === "preview_only" ? "stop" : "tighten_context",
      stopAfterPreview: recoveredProfile.applyMode === "preview_only",
      rationale: ["Recovered legacy control-model summary from persisted session state."],
      summary: `Recovered ${recoveredProfile.name} orchestration summary from durable session state.`
    },
    retryStrategy: storedControlModel?.retryStrategy ?? null,
    refinementDecision: storedControlModel?.refinementDecision ?? null,
    escalationDecision: storedControlModel?.escalationDecision ?? null,
    targetedRefinement: storedControlModel?.targetedRefinement ?? recoveredContextTrace?.targetedRefinement ?? null
  };

  const session: TaskSessionRecord = {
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
          controlModel: recoveredControlModel,
          workflowProfile: recoveredProfile,
          verificationPolicy: recoveredPolicy,
          unifiedVerification: recoveredUnified,
          contextTrace: recoveredContextTrace
            ? {
                ...recoveredContextTrace,
                contextSources: recoveredContextTrace.contextSources ?? [],
                repoIntelligenceContext: recoveredContextTrace.repoIntelligenceContext ?? "No repo-intelligence context.",
                languageHintContext: recoveredContextTrace.languageHintContext ?? "No language-intelligence hints.",
                grepContext: recoveredContextTrace.grepContext ?? "No grep_search results.",
                additionalFileContext: recoveredContextTrace.additionalFileContext ?? "No additional file context.",
                contextPruning: recoveredContextTrace.contextPruning ?? recoveredControlModel.contextPruning ?? null,
                refinementDecision: recoveredContextTrace.refinementDecision ?? recoveredControlModel.refinementDecision ?? null,
                escalationDecision: recoveredContextTrace.escalationDecision ?? recoveredControlModel.escalationDecision ?? null,
                targetedRefinement: recoveredContextTrace.targetedRefinement ?? recoveredControlModel.targetedRefinement ?? null
              } as ContextTrace
            : null,
          recentHistory: {
            timeline: input.latestResult.recentHistory?.timeline ?? input.timeline.slice(-RECENT_TIMELINE_EVENTS),
            attempts: input.latestResult.recentHistory?.attempts ?? input.attempts.slice(-RECENT_ATTEMPTS)
          }
        } as SessionResultSnapshot
      : null,
    timeline: input.timeline,
    attempts: input.attempts,
    governor
  };

  if (session.latestResult) {
    session.latestResult.remediation = buildPatchRemediationSummary({
      patchApplyResult: session.latestResult.patchApplyResult,
      patchPreview: session.latestResult.patchPreview,
      rePreviewResult: session.latestResult.rePreviewResult,
      pendingApprovals: session.pendingApprovals,
      previousRemediation: session.latestResult.remediation
    });
  }

  syncLatestResultRecentHistory(session);
  return session;
}

function persistSessions(reason: string): void {
  if (!storeInitialized) {
    return;
  }

  const payload: PersistedStore = {
    version: SESSION_STORE_VERSION,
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
      const session = restoreSession(record);
      sessions.set(record.id, session);
    }
    storeInitialized = true;
    for (const session of sessions.values()) {
      recordTimelineEvent(session, {
        type: "recovery_loaded",
        summary: `Recovered session ${session.id} from durable store.`,
        payload: {
          status: session.status,
          attempts: session.attempts.length,
          events: session.timeline.length,
          storagePath: sessionStorePath
        }
      });
      session.updatedAt = nowIso();
      syncLatestResultRecentHistory(session);
    }
    storeDiagnostics.loadedSessions = sessions.size;
    console.info("[session-store] recovered sessions", { path: sessionStorePath, sessions: sessions.size });
    if (sessions.size > 0) {
      persistSessions("recovery-loaded");
    }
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
      syncLatestResultRecentHistory(existing);
      persistSessions("continue-session");
      return existing;
    }
  }

  const timestamp = nowIso();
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
    createdAt: timestamp,
    updatedAt: timestamp,
    pendingApprovals: [],
    latestResult: null,
    timeline: [],
    attempts: [],
    governor: new ToolGovernor()
  };
  sessions.set(id, session);
  recordTimelineEvent(session, {
    type: "session_created",
    summary: `Created session for ${truncateText(input.task, 80)}.`,
    payload: {
      repoPath: input.repoPath,
      workflowProfile: input.workflowProfile ?? null,
      entryFile: input.entryFile ?? null
    },
    timestamp
  });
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

export function getSessionTimeline(sessionId: string): SessionTimelineEvent[] {
  ensureSessionStoreInitialized();
  return [...(sessions.get(sessionId)?.timeline ?? [])];
}

export function getSessionAttempts(sessionId: string): SessionAttemptRecord[] {
  ensureSessionStoreInitialized();
  return [...(sessions.get(sessionId)?.attempts ?? [])];
}

export function getSessionHistory(sessionId: string): SessionHistorySnapshot | null {
  ensureSessionStoreInitialized();
  const session = sessions.get(sessionId);
  if (!session) {
    return null;
  }
  return {
    sessionId: session.id,
    sessionStatus: session.status,
    timeline: [...session.timeline],
    attempts: [...session.attempts]
  };
}

export function getLatestSessionResultSnapshot(sessionId: string): {
  sessionId: string;
  status: SessionStatus;
  latestResult: SessionResultSnapshot | null;
  pendingApprovals: PendingApproval[];
  recentHistory: SessionRecentHistory;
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
    pendingApprovals: listPendingApprovals(session.id),
    recentHistory: getRecentHistory(session)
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

  const attempt = createAttempt(session, {
    trigger: session.attempts.length > 0 ? "retry_plan" : "initial_plan",
    reason: session.attempts.length > 0
      ? `Retry planned for ${workflowProfile.name} workflow.`
      : `Initial plan generated for ${workflowProfile.name} workflow.`,
    traceIds: uniqueStrings([
      input.executionTrace?.traceId ?? null,
      input.verificationResult?.trace.traceId ?? null,
      input.browserVerificationResult?.trace.traceId ?? null
    ])
  });

  session.latestResult = {
    classification: input.classification,
    controlModel: input.controlModel,
    workflowProfile,
    verificationPolicy,
    promptShape: input.promptShape,
    plan: input.plan,
    patchPreview: input.patchPreview,
    patchApplyResult: input.patchApplyResult ?? null,
    remediation: input.remediation ?? null,
    rePreviewResult: input.rePreviewResult ?? null,
    verificationResult: input.verificationResult ?? null,
    browserVerificationResult: input.browserVerificationResult ?? null,
    unifiedVerification: initialUnifiedVerification,
    executionTrace: input.executionTrace,
    contextTrace: input.contextTrace,
    toolGovernorAudit: input.toolGovernorAudit,
    recentHistory: getRecentHistory(session)
  };
  updateLatestRefinementDecision(session, input.controlModel.refinementDecision);
  updateLatestEscalationDecision(session, input.controlModel.escalationDecision);
  updateLatestTargetedRefinement(session, input.controlModel.targetedRefinement);

  recordTimelineEvent(session, {
    type: "task_planned",
    summary: `Attempt ${attempt.attemptNumber} planned: ${input.plan.summary || "Plan recorded."}`,
    payload: {
      workflow: workflowProfile.name,
      steps: input.plan.steps.length,
      candidateFiles: input.plan.candidateFiles.length,
      autonomy: input.controlModel.autonomyHints.summary,
      context: input.controlModel.contextPruning?.summary ?? "No context pruning summary."
    },
    traceIds: uniqueStrings([input.executionTrace?.traceId ?? null]),
    attemptNumber: attempt.attemptNumber
  });

  if (input.controlModel.refinementDecision) {
    recordTimelineEvent(session, {
      type: "refinement_decided",
      summary: input.controlModel.refinementDecision.summary,
      payload: {
        reason: input.controlModel.refinementDecision.reasonKind,
        strategy: input.controlModel.refinementDecision.strategy,
        attempted: input.controlModel.refinementDecision.attempted,
        blocked: input.controlModel.refinementDecision.blocked
      },
      traceIds: uniqueStrings([input.executionTrace?.traceId ?? null]),
      attemptNumber: attempt.attemptNumber
    });
    updateAttempt(session, attempt.attemptNumber, {
      refinementAttempted: input.controlModel.refinementDecision.attempted,
      refinementSummary: input.controlModel.refinementDecision.summary,
      refinementInputSummary: input.controlModel.targetedRefinement?.refinementInputSummary,
      blockedReason: input.controlModel.refinementDecision.blocked ? input.controlModel.refinementDecision.rationale : undefined
    });
  }

  if (input.controlModel.targetedRefinement) {
    recordTimelineEvent(session, {
      type: "refinement_input_selected",
      summary: input.controlModel.targetedRefinement.refinementInputSummary,
      payload: {
        evidenceCount: input.controlModel.targetedRefinement.selectedEvidence.length,
        implicatedFiles: input.controlModel.targetedRefinement.implicatedFiles.join(", "),
        signals: input.controlModel.targetedRefinement.selectedVerificationSignals.join(", "),
        localizedTargets: input.controlModel.targetedRefinement.localizedTargets.length,
        localizedRanges: input.controlModel.targetedRefinement.selectedRanges
          .map((range) => `${compactPath(range.filePath)}:${range.startLine ?? "?"}-${range.endLine ?? range.startLine ?? "?"}`)
          .join(", ")
      },
      traceIds: input.controlModel.targetedRefinement.traceIds,
      attemptNumber: attempt.attemptNumber
    });
    updateAttempt(session, attempt.attemptNumber, {
      refinementInputSummary: input.controlModel.targetedRefinement.refinementInputSummary
    });
  }

  if (input.controlModel.refinementDecision?.attempted) {
    recordTimelineEvent(session, {
      type: "refinement_attempted",
      summary: `Refinement attempted: ${input.controlModel.refinementDecision.nextStep}`,
      payload: {
        contextMode: input.controlModel.refinementDecision.contextMode,
        toolPreference: input.controlModel.refinementDecision.toolPreference
      },
      traceIds: uniqueStrings([input.executionTrace?.traceId ?? null]),
      attemptNumber: attempt.attemptNumber
    });
  }

  if (input.controlModel.escalationDecision) {
    recordTimelineEvent(session, {
      type: "patch_escalation_decided",
      summary: input.controlModel.escalationDecision.summary,
      payload: {
        decision: input.controlModel.escalationDecision.decision,
        blocked: input.controlModel.escalationDecision.blocked,
        allowApply: input.controlModel.escalationDecision.allowsApplyAfterApproval,
        strongerVerification: input.controlModel.escalationDecision.requiresStrongerVerification
      },
      traceIds: uniqueStrings([input.executionTrace?.traceId ?? null]),
      attemptNumber: attempt.attemptNumber
    });
    updateAttempt(session, attempt.attemptNumber, {
      escalationSummary: input.controlModel.escalationDecision.summary,
      blockedReason: input.controlModel.escalationDecision.blocked ? input.controlModel.escalationDecision.reason : undefined
    });
  }

  const patchEntries = input.patchPreview ? getPatchEntries(input.patchPreview) : [];
  if (input.patchPreview) {
    recordTimelineEvent(session, {
      type: "patch_preview_generated",
      summary: `Patch preview prepared for ${summarizePatchScope(input.patchPreview)}.`,
      payload: {
        filePath: input.patchPreview.filePath,
        confidence: input.patchPreview.confidence,
        lineDelta: input.patchPreview.diffMetadata?.lineDelta ?? null,
        fileCount: patchEntries.length,
        totalLineDelta: input.patchPreview.totalLineDelta ?? null
      },
      traceIds: uniqueStrings([input.executionTrace?.traceId ?? null]),
      attemptNumber: attempt.attemptNumber
    });
  }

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
              summary: `${session.latestResult.unifiedVerification.summary} Preview-only workflow kept this run in inspect mode.`,
              traceIds: session.latestResult.unifiedVerification.traceIds
            },
            recentHistory: getRecentHistory(session)
          }
        : null;
      updateLatestRetryStrategy(session, input.controlModel.retryStrategy);
      updateAttempt(session, attempt.attemptNumber, {
        status: "preview_only",
        outcome: `Preview generated for ${summarizePatchScope(input.patchPreview)}; apply disabled by workflow.`,
        completedAt: nowIso()
      });
      session.updatedAt = nowIso();
      syncLatestResultRecentHistory(session);
      persistSessions("record-plan-result-preview-only");
      return { session, createdApproval };
    }

    if (input.controlModel.escalationDecision && !input.controlModel.escalationDecision.allowsApplyAfterApproval) {
      session.status = input.controlModel.escalationDecision.blocked ? "failed" : "active";
      updateLatestRetryStrategy(session, input.controlModel.retryStrategy);
      updateLatestRefinementDecision(session, input.controlModel.refinementDecision);
      updateLatestEscalationDecision(session, input.controlModel.escalationDecision);
      updateAttempt(session, attempt.attemptNumber, {
        status: input.controlModel.escalationDecision.blocked ? "failed" : "blocked",
        outcome: input.controlModel.escalationDecision.summary,
        completedAt: nowIso(),
        refinementAttempted: input.controlModel.refinementDecision?.attempted ?? false,
        refinementSummary: input.controlModel.refinementDecision?.summary,
        refinementInputSummary: input.controlModel.targetedRefinement?.refinementInputSummary,
        escalationSummary: input.controlModel.escalationDecision.summary,
        blockedReason: input.controlModel.escalationDecision.reason
      });
      session.updatedAt = nowIso();
      syncLatestResultRecentHistory(session);
      persistSessions("record-plan-result-escalation-gated");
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
        scope: "session_patch",
        governorActionKey: "write_file",
        status: "pending",
        reason: decision.reason,
        traceId: decision.traceId,
        targetFilePath: input.patchPreview.filePath,
        targetFilePaths: patchEntries.map((entry) => entry.filePath),
        patchFileCount: patchEntries.length,
        patchPreview: input.patchPreview,
        createdAt: nowIso()
      };
      session.pendingApprovals.push(approval);
      session.status = "awaiting_approval";
      createdApproval = approval;
      recordTimelineEvent(session, {
        type: "approval_requested",
        summary: `Approval requested to apply ${summarizePatchScope(input.patchPreview)}.`,
        payload: {
          approvalId: approval.id,
          action: approval.action,
          filePath: approval.targetFilePath,
          reason: approval.reason,
          fileCount: approval.patchFileCount
        },
        traceIds: [approval.traceId],
        attemptNumber: attempt.attemptNumber
      });
      updateAttempt(session, attempt.attemptNumber, {
        status: "awaiting_approval",
        outcome: `Awaiting approval to apply ${summarizePatchScope(input.patchPreview)}.`,
        traceIds: [approval.traceId],
        refinementAttempted: input.controlModel.refinementDecision?.attempted ?? false,
        refinementSummary: input.controlModel.refinementDecision?.summary,
        refinementInputSummary: input.controlModel.targetedRefinement?.refinementInputSummary,
        escalationSummary: input.controlModel.escalationDecision?.summary
      });
    } else {
      updateLatestRetryStrategy(session, input.controlModel.retryStrategy);
      updateAttempt(session, attempt.attemptNumber, {
        status: decision.result === "auto-approved" ? "ready_to_resume" : "blocked",
        outcome: truncateText(`Governor decision: ${decision.result}. ${decision.reason}`, MAX_SUMMARY_LENGTH),
        traceIds: [decision.traceId],
        refinementAttempted: input.controlModel.refinementDecision?.attempted ?? false,
        refinementSummary: input.controlModel.refinementDecision?.summary,
        refinementInputSummary: input.controlModel.targetedRefinement?.refinementInputSummary,
        escalationSummary: input.controlModel.escalationDecision?.summary
      });
    }
  } else {
    updateAttempt(session, attempt.attemptNumber, {
      status: "planned",
      outcome: "Plan completed without patch preview.",
      completedAt: nowIso(),
      refinementAttempted: input.controlModel.refinementDecision?.attempted ?? false,
      refinementSummary: input.controlModel.refinementDecision?.summary,
      refinementInputSummary: input.controlModel.targetedRefinement?.refinementInputSummary,
      escalationSummary: input.controlModel.escalationDecision?.summary
    });
  }

  session.updatedAt = nowIso();
  syncLatestResultRecentHistory(session);
  persistSessions("record-plan-result");
  return { session, createdApproval };
}

export async function decideApproval(
  sessionId: string,
  approvalId: string,
  decision: ApprovalDecision
): Promise<PendingApproval> {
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
    session.status = approval.scope === "remediation_file" ? "active" : "ready_to_resume";
    session.governor.rememberApproval(session.id, getGovernorActionKey(approval));
  } else if (decision === "deny") {
    approval.status = "denied";
    session.status = approval.scope === "remediation_file" ? "active" : "denied";
  } else {
    approval.status = "cancelled";
    session.status = "active";
  }

  const attempt = findAttemptByTraceId(session, approval.traceId);
  approval.decidedAt = nowIso();
  session.updatedAt = approval.decidedAt;
  recordTimelineEvent(session, {
    type: "approval_decided",
    summary: `${approval.scope === "remediation_file" ? "Remediation approval" : "Approval"} ${decision}d for ${approval.patchFileCount > 1 ? `${approval.patchFileCount} files` : compactPath(approval.targetFilePath)}.`,
    payload: {
      approvalId: approval.id,
      decision,
      scope: approval.scope,
      filePath: approval.targetFilePath,
      status: approval.status,
      fileCount: approval.patchFileCount
    },
    traceIds: [approval.traceId],
    attemptNumber: attempt?.attemptNumber
  });
  if (decision !== "approve") {
    const { refinementDecision, escalationDecision } = buildRefinementAndEscalationForStop(session, {
      workflow: session.latestResult?.workflowProfile.name ?? session.selectedWorkflowProfile ?? "investigation",
      reasonKind: "approval_denial"
    });
    const targetedRefinement = await buildVerificationAwareRefinementInput({
      workflow: session.latestResult?.workflowProfile.name ?? session.selectedWorkflowProfile ?? "investigation",
      repoPath: session.repoPath,
      entryFile: session.entryFile,
      reasonKind: "approval_denial",
      unifiedVerification: session.latestResult?.unifiedVerification ?? null,
      executionTrace: session.latestResult?.executionTrace ?? null,
      contextTrace: session.latestResult?.contextTrace ?? null,
      timeline: session.timeline,
      attempts: session.attempts,
      toolGovernorAudit: session.governor.getAuditRecords(),
      patchPreview: session.latestResult?.patchPreview ?? null
    });
    updateLatestRefinementDecision(session, refinementDecision);
    updateLatestEscalationDecision(session, escalationDecision);
    updateLatestTargetedRefinement(session, targetedRefinement);
    if (targetedRefinement) {
      recordTimelineEvent(session, {
        type: "refinement_input_selected",
        summary: targetedRefinement.refinementInputSummary,
        payload: {
          evidenceCount: targetedRefinement.selectedEvidence.length,
          implicatedFiles: targetedRefinement.implicatedFiles.join(", "),
          localizedTargets: targetedRefinement.localizedTargets.length,
          localizedRanges: targetedRefinement.selectedRanges
            .map((range) => `${compactPath(range.filePath)}:${range.startLine ?? "?"}-${range.endLine ?? range.startLine ?? "?"}`)
            .join(", ")
        },
        traceIds: targetedRefinement.traceIds,
        attemptNumber: attempt?.attemptNumber
      });
    }
    updateLatestRetryStrategy(session, chooseRetryStrategy({
      workflow: session.latestResult?.workflowProfile.name ?? session.selectedWorkflowProfile ?? "investigation",
      reasonKind: "approval_denial"
    }));
  }
  const refreshedRemediation = buildPatchRemediationSummary({
    patchApplyResult: session.latestResult?.patchApplyResult ?? null,
    patchPreview: session.latestResult?.patchPreview ?? null,
    rePreviewResult: session.latestResult?.rePreviewResult ?? null,
    pendingApprovals: session.pendingApprovals,
    previousRemediation: session.latestResult?.remediation ?? null
  });
  updateLatestRemediation(session, refreshedRemediation);
  updateAttempt(session, attempt?.attemptNumber, {
    status: decision === "approve"
      ? (approval.scope === "remediation_file" ? "preview_only" : "ready_to_resume")
      : "blocked",
    outcome: decision === "approve"
      ? `${approval.scope === "remediation_file" ? "Remediation approval granted" : "Approval granted"} for ${approval.patchFileCount > 1 ? `${approval.patchFileCount} files` : compactPath(approval.targetFilePath)}.`
      : `${decision === "deny" ? "Approval denied" : "Approval cancelled"} for ${approval.patchFileCount > 1 ? `${approval.patchFileCount} files` : compactPath(approval.targetFilePath)}.`,
    traceIds: [approval.traceId],
    completedAt: decision === "approve" ? undefined : approval.decidedAt,
    refinementSummary: decision === "approve" ? undefined : session.latestResult?.controlModel?.refinementDecision?.summary,
    refinementInputSummary: decision === "approve" ? undefined : session.latestResult?.controlModel?.targetedRefinement?.refinementInputSummary,
    escalationSummary: decision === "approve" ? undefined : session.latestResult?.controlModel?.escalationDecision?.summary,
    blockedReason: decision === "approve" ? undefined : session.latestResult?.controlModel?.escalationDecision?.reason
  });
  syncLatestResultRecentHistory(session);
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

function getPatchEntries(patchPreview: PatchPreview | null | undefined): NonNullable<PatchPreview["filePatches"]> {
  if (!patchPreview) {
    return [];
  }
  const entries = patchPreview.filePatches?.length
    ? patchPreview.filePatches
    : [{
        filePath: patchPreview.filePath,
        beforeSnippet: patchPreview.beforeSnippet,
        afterSnippet: patchPreview.afterSnippet,
        rationale: patchPreview.rationale,
        confidence: patchPreview.confidence,
        diffMetadata: patchPreview.diffMetadata
      }];
  return entries.slice(0, 3);
}

function summarizePatchScope(patchPreview: PatchPreview): string {
  const entries = getPatchEntries(patchPreview);
  const label = entries.length === 1
    ? compactPath(entries[0]!.filePath)
    : `${entries.length} files`;
  return label;
}

function createSingleFilePatchPreview(entry: FilePatchPreviewEntry): PatchPreview {
  return {
    filePath: entry.filePath,
    beforeSnippet: entry.beforeSnippet,
    afterSnippet: entry.afterSnippet,
    rationale: entry.rationale,
    confidence: entry.confidence,
    diffMetadata: entry.diffMetadata,
    summary: `Prepared focused file patch for ${compactPath(entry.filePath)}.`,
    fileCount: 1,
    totalLineDelta: entry.diffMetadata?.lineDelta ?? 0,
    filePatches: [entry]
  };
}

function createPatchApplyResult(input: {
  traceId: string;
  attempted: string[];
  results: PatchApplyResult["results"];
}): PatchApplyResult {
  const filesApplied = input.results.filter((item) => item.status === "applied").map((item) => item.filePath);
  const filesSkipped = input.results.filter((item) => item.status !== "applied").map((item) => item.filePath);
  const conflicts = input.results
    .filter((item) => item.status === "conflict")
    .map((item) => ({
      filePath: item.filePath,
      kind: item.conflictKind ?? "invalid_anchor",
      reason: item.reason
    }));
  const partial = filesApplied.length > 0 && filesSkipped.length > 0;
  const summary = filesApplied.length === input.attempted.length
    ? `Applied ${filesApplied.length} file patch${filesApplied.length === 1 ? "" : "es"} successfully.`
    : filesApplied.length === 0
      ? `Applied 0 of ${input.attempted.length} file patches; all changes were refused safely.`
      : `Applied ${filesApplied.length} of ${input.attempted.length} file patches; ${filesSkipped.length} skipped due to conflicts or low confidence.`;

  return {
    filesAttempted: input.attempted,
    filesApplied,
    filesSkipped,
    conflicts,
    results: input.results,
    summary,
    partial,
    traceId: input.traceId,
    source: "patch-apply-v1"
  };
}

export interface ResumeSessionInput {
  verificationCommand?: string;
  browserVerification?: BrowserVerificationInput;
}

export interface RecordRePreviewResultInput {
  rePreviewResult: PatchRePreviewResult;
}

export interface RequestRemediationApprovalInput {
  filePath: string;
}

export interface ApplyRemediationFileInput {
  filePath: string;
}

async function applyPatchPreviewSafely(input: {
  repoPath: string;
  patchPreview: PatchPreview;
  traceId: string;
}): Promise<PatchApplyResult> {
  const attempted = getPatchEntries(input.patchPreview).map((entry) => entry.filePath);
  const results: PatchApplyResult["results"] = [];
  const seenFilePaths = new Set<string>();
  const nextContents = new Map<string, string>();

  for (const entry of getPatchEntries(input.patchPreview)) {
    if (seenFilePaths.has(entry.filePath)) {
      results.push({
        filePath: entry.filePath,
        status: "conflict",
        matchCount: null,
        reason: "Duplicate file target in multi-file patch preview.",
        confidence: entry.confidence,
        conflictKind: "duplicate_target"
      });
      continue;
    }
    seenFilePaths.add(entry.filePath);

    if (!isPathInsideRepo(input.repoPath, entry.filePath)) {
      results.push({
        filePath: entry.filePath,
        status: "conflict",
        matchCount: null,
        reason: "Target file path is outside repo boundary.",
        confidence: entry.confidence,
        conflictKind: "outside_repo"
      });
      continue;
    }

    if (!entry.beforeSnippet || typeof entry.beforeSnippet !== "string") {
      results.push({
        filePath: entry.filePath,
        status: "conflict",
        matchCount: null,
        reason: "Patch preview beforeSnippet is invalid for apply.",
        confidence: entry.confidence,
        conflictKind: "invalid_anchor"
      });
      continue;
    }

    if (entry.confidence < MIN_APPLY_CONFIDENCE) {
      results.push({
        filePath: entry.filePath,
        status: "skipped",
        matchCount: null,
        reason: `Patch confidence ${entry.confidence.toFixed(2)} is below the safe apply threshold.`,
        confidence: entry.confidence,
        conflictKind: "low_confidence"
      });
      continue;
    }

    let current = "";
    try {
      current = await fs.readFile(entry.filePath, "utf8");
    } catch (error) {
      results.push({
        filePath: entry.filePath,
        status: "conflict",
        matchCount: null,
        reason: error instanceof Error ? `Read failed during apply: ${error.message}` : "Read failed during apply.",
        confidence: entry.confidence,
        conflictKind: "read_failed"
      });
      continue;
    }

    const occurrences = countOccurrences(current, entry.beforeSnippet);
    if (occurrences === 0) {
      results.push({
        filePath: entry.filePath,
        status: "conflict",
        matchCount: 0,
        reason: "beforeSnippet anchor was not found in the target file.",
        confidence: entry.confidence,
        conflictKind: "missing_anchor"
      });
      continue;
    }
    if (occurrences > 1) {
      results.push({
        filePath: entry.filePath,
        status: "conflict",
        matchCount: occurrences,
        reason: "beforeSnippet anchor matched more than once in the target file.",
        confidence: entry.confidence,
        conflictKind: "ambiguous_anchor"
      });
      continue;
    }

    nextContents.set(entry.filePath, current.replace(entry.beforeSnippet, entry.afterSnippet));
    results.push({
      filePath: entry.filePath,
      status: "applied",
      matchCount: occurrences,
      reason: "Patch applied safely.",
      confidence: entry.confidence
    });
  }

  for (const [filePath, next] of nextContents) {
    try {
      await fs.writeFile(filePath, next, "utf8");
    } catch (error) {
      const result = results.find((item) => item.filePath === filePath);
      if (result) {
        result.status = "conflict";
        result.reason = error instanceof Error ? `Write failed during apply: ${error.message}` : "Write failed during apply.";
        result.matchCount = null;
        result.conflictKind = "write_failed";
      }
    }
  }

  return createPatchApplyResult({
    traceId: input.traceId,
    attempted,
    results
  });
}

export function recordRePreviewResult(
  sessionId: string,
  input: RecordRePreviewResultInput
): TaskSessionRecord {
  ensureSessionStoreInitialized();
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }
  if (!session.latestResult) {
    throw new Error(`Latest session result not found: ${sessionId}`);
  }

  const remediation = buildPatchRemediationSummary({
    patchApplyResult: session.latestResult.patchApplyResult,
    patchPreview: session.latestResult.patchPreview,
    rePreviewResult: input.rePreviewResult,
    pendingApprovals: session.pendingApprovals,
    previousRemediation: session.latestResult.remediation
  });

  updateLatestRePreviewResult(session, input.rePreviewResult);
  updateLatestRemediation(session, remediation);
  session.latestResult.executionTrace?.controlModelDecisions.push({
    stage: "repreview_generation",
    selectedWorkflow: session.latestResult.workflowProfile.name,
    summary: input.rePreviewResult.summary,
    rationale: input.rePreviewResult.targetFilePaths.map((filePath) => compactPath(filePath))
  });
  if (session.latestResult.contextTrace) {
    session.latestResult.contextTrace.rePreviewSummary = input.rePreviewResult.summary;
    session.latestResult.contextTrace.remediationSummary = remediation?.summary ?? session.latestResult.contextTrace.remediationSummary ?? null;
  }

  const attempt = createAttempt(session, {
    trigger: "repreview_unresolved",
    reason: `Focused re-preview requested for ${input.rePreviewResult.targetFilePaths.length === 1 ? compactPath(input.rePreviewResult.targetFilePaths[0]!) : `${input.rePreviewResult.targetFilePaths.length} unresolved files`}.`,
    traceIds: [input.rePreviewResult.traceId]
  });
  recordTimelineEvent(session, {
    type: "repreview_generated",
    summary: input.rePreviewResult.summary,
    payload: {
      fileCount: input.rePreviewResult.targetFilePaths.length,
      files: input.rePreviewResult.targetFilePaths.map((filePath) => compactPath(filePath)).join(", ")
    },
    traceIds: [input.rePreviewResult.traceId],
    attemptNumber: attempt.attemptNumber
  });
  updateAttempt(session, attempt.attemptNumber, {
    status: "preview_only",
    outcome: input.rePreviewResult.summary,
    completedAt: nowIso(),
    traceIds: [input.rePreviewResult.traceId],
    remediationSummary: remediation?.summary,
    rePreviewSummary: input.rePreviewResult.summary
  });

  session.updatedAt = nowIso();
  syncLatestResultRecentHistory(session);
  persistSessions("repreview-generated");
  return session;
}

export function requestRemediationApproval(
  sessionId: string,
  input: RequestRemediationApprovalInput
): { session: TaskSessionRecord; approval: PendingApproval } {
  ensureSessionStoreInitialized();
  const session = sessions.get(sessionId);
  if (!session?.latestResult) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  const remediationFile = session.latestResult.remediation?.remediationFiles.find((item) => item.filePath === input.filePath);
  if (!remediationFile) {
    throw new Error(`Remediation file not found: ${input.filePath}`);
  }
  if (remediationFile.followUp.applyOutcome) {
    throw new Error(`Focused remediation apply already attempted for ${input.filePath}.`);
  }
  const sourcePatch = remediationFile.followUp.sourcePatch;
  if (!sourcePatch) {
    throw new Error(`Focused re-preview patch not available for ${input.filePath}.`);
  }
  if (getRemediationApprovalForFile(session.pendingApprovals, input.filePath)) {
    throw new Error(`Remediation approval already exists for ${input.filePath}.`);
  }

  const traceId = `trace-${Date.now()}-${Math.random().toString(36).slice(2, 10)}-remediation-approval`;
  const governorActionKey = `write_file_remediation:${path.resolve(input.filePath)}`;
  const decision = session.governor.evaluateAction({
    traceId,
    sessionId: session.id,
    action: governorActionKey
  });
  session.latestResult.executionTrace?.toolDecisions.push({
    traceId: decision.traceId,
    action: "write_file_remediation",
    risk: decision.risk,
    result: decision.result,
    reason: decision.reason
  });
  if (decision.result !== "requires-approval") {
    throw new Error(`Unexpected remediation approval policy result: ${decision.result}.`);
  }

  const approval: PendingApproval = {
    id: createApprovalId(),
    action: "write_file_remediation",
    scope: "remediation_file",
    governorActionKey,
    status: "pending",
    reason: decision.reason,
    traceId,
    targetFilePath: input.filePath,
    targetFilePaths: [input.filePath],
    patchFileCount: 1,
    patchPreview: createSingleFilePatchPreview(sourcePatch),
    remediationFilePath: input.filePath,
    createdAt: nowIso()
  };
  session.pendingApprovals.push(approval);
  session.status = "awaiting_approval";
  session.latestResult.executionTrace?.controlModelDecisions.push({
    stage: "remediation_reapproval",
    selectedWorkflow: session.latestResult.workflowProfile.name,
    summary: `Requested file-scoped approval for ${compactPath(input.filePath)}.`,
    rationale: [remediationFile.followUp.rationale]
  });

  const attempt = createAttempt(session, {
    trigger: "remediation_reapproval",
    reason: `File-scoped approval requested for ${compactPath(input.filePath)}.`,
    traceIds: [traceId]
  });
  recordTimelineEvent(session, {
    type: "approval_requested",
    summary: `Remediation approval requested for ${compactPath(input.filePath)}.`,
    payload: {
      approvalId: approval.id,
      scope: approval.scope,
      filePath: approval.targetFilePath,
      action: approval.action
    },
    traceIds: [traceId],
    attemptNumber: attempt.attemptNumber
  });
  updateAttempt(session, attempt.attemptNumber, {
    status: "awaiting_approval",
    outcome: `Awaiting file-scoped approval for ${compactPath(input.filePath)}.`,
    traceIds: [traceId],
    remediationSummary: session.latestResult.remediation?.summary,
    rePreviewSummary: session.latestResult.rePreviewResult?.summary
  });

  const remediation = buildPatchRemediationSummary({
    patchApplyResult: session.latestResult.patchApplyResult,
    patchPreview: session.latestResult.patchPreview,
    rePreviewResult: session.latestResult.rePreviewResult,
    pendingApprovals: session.pendingApprovals,
    previousRemediation: session.latestResult.remediation
  });
  updateLatestRemediation(session, remediation);
  session.updatedAt = nowIso();
  syncLatestResultRecentHistory(session);
  persistSessions("remediation-approval-requested");
  return { session, approval };
}

export async function applyRemediationFile(
  sessionId: string,
  input: ApplyRemediationFileInput
): Promise<{
  session: TaskSessionRecord;
  applyOutcome: PatchRemediationApplyOutcome;
}> {
  ensureSessionStoreInitialized();
  const session = sessions.get(sessionId);
  if (!session?.latestResult) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  const remediationFile = session.latestResult.remediation?.remediationFiles.find((item) => item.filePath === input.filePath);
  if (!remediationFile) {
    throw new Error(`Remediation file not found: ${input.filePath}`);
  }
  if (!remediationFile.followUp.sourcePatch) {
    throw new Error(`Focused re-preview patch not available for ${input.filePath}.`);
  }
  if (!remediationFile.followUp.secondApplyAllowed) {
    throw new Error(`Focused remediation apply is not available for ${input.filePath}.`);
  }

  const approval = getRemediationApprovalForFile(session.pendingApprovals, input.filePath);
  if (!approval || approval.status !== "approved") {
    throw new Error(`Approved remediation file action not found for ${input.filePath}.`);
  }

  const traceId = `${approval.traceId}-apply`;
  const applyAttempt = findAttemptByTraceId(session, approval.traceId) ?? createAttempt(session, {
    trigger: "remediation_apply",
    reason: `File-scoped apply requested for ${compactPath(input.filePath)}.`,
    traceIds: [traceId]
  });
  recordTimelineEvent(session, {
    type: "remediation_apply_started",
    summary: `Remediation apply started for ${compactPath(input.filePath)}.`,
    payload: {
      approvalId: approval.id,
      filePath: input.filePath
    },
    traceIds: [traceId],
    attemptNumber: applyAttempt.attemptNumber
  });

  const decision = session.governor.evaluateAction({
    traceId,
    sessionId: session.id,
    action: getGovernorActionKey(approval)
  });
  session.latestResult.executionTrace?.toolDecisions.push({
    traceId: decision.traceId,
    action: approval.action,
    risk: decision.risk,
    result: decision.result,
    reason: decision.reason
  });

  let applyOutcome: PatchRemediationApplyOutcome;
  let remediationVerification: PatchRemediationVerification | null = null;
  if (decision.result !== "auto-approved") {
    applyOutcome = {
      filePath: input.filePath,
      status: "blocked",
      summary: `Remediation apply blocked for ${compactPath(input.filePath)}.`,
      reason: decision.reason,
      confidence: remediationFile.followUp.sourcePatch.confidence,
      traceId,
      source: "patch-remediation-apply-v1"
    };
  } else {
    const patchApplyResult = await applyPatchPreviewSafely({
      repoPath: session.repoPath,
      patchPreview: createSingleFilePatchPreview(remediationFile.followUp.sourcePatch),
      traceId
    });
    const fileResult = patchApplyResult.results[0]!;
    applyOutcome = {
      filePath: input.filePath,
      status: fileResult.status === "applied" ? "applied" : fileResult.status,
      summary: patchApplyResult.summary,
      reason: fileResult.reason,
      confidence: fileResult.confidence,
      conflictKind: fileResult.conflictKind,
      traceId,
      source: "patch-remediation-apply-v1"
    };
    if (fileResult.status === "applied") {
      approval.status = "applied";
      approval.decidedAt = nowIso();
      remediationVerification = await runFileScopedRemediationVerification({
        session,
        filePath: input.filePath,
        approval,
        attemptNumber: applyAttempt.attemptNumber
      });
    }
  }

  const previousRemediation = session.latestResult.remediation;
  const updatedPreviousRemediation: PatchRemediationSummary | null = previousRemediation
    ? {
        ...previousRemediation,
        remediationFiles: previousRemediation.remediationFiles.map((item) =>
          item.filePath === input.filePath
            ? {
                ...item,
                followUp: {
                  ...item.followUp,
                  applyOutcome,
                  verification: remediationVerification,
                  resolved: remediationVerification?.resolved ?? false,
                  secondApplyAllowed: false
                }
              }
            : item
        )
      }
    : previousRemediation;
  const remediation = buildPatchRemediationSummary({
    patchApplyResult: session.latestResult.patchApplyResult,
    patchPreview: session.latestResult.patchPreview,
    rePreviewResult: session.latestResult.rePreviewResult,
    pendingApprovals: session.pendingApprovals,
    previousRemediation: updatedPreviousRemediation
  });
  updateLatestRemediation(session, remediation);
  session.latestResult.executionTrace?.controlModelDecisions.push({
    stage: "remediation_second_apply",
    selectedWorkflow: session.latestResult.workflowProfile.name,
    summary: applyOutcome.summary,
    rationale: [applyOutcome.reason]
  });
  if (remediationVerification) {
    session.latestResult.executionTrace?.controlModelDecisions.push({
      stage: "remediation_verification_hints",
      selectedWorkflow: session.latestResult.workflowProfile.name,
      summary: remediationVerification.verificationHintSummary ?? remediationVerification.summary,
      rationale: uniqueStrings([
        remediationVerification.selectionReason,
        ...(remediationVerification.selectedVerificationHints?.rationale ?? [])
      ])
    });
    session.latestResult.executionTrace?.controlModelDecisions.push({
      stage: "remediation_reverification",
      selectedWorkflow: session.latestResult.workflowProfile.name,
      summary: remediationVerification.summary,
      rationale: uniqueStrings([
        remediationVerification.verificationHintSummary,
        remediationVerification.selectionReason,
        remediationVerification.evidenceSummary ?? remediationVerification.summary
      ])
    });
  }
  if (session.latestResult.contextTrace) {
    session.latestResult.contextTrace.remediationVerificationHintSummary = remediationVerification?.verificationHintSummary ?? null;
    session.latestResult.contextTrace.remediationVerificationSummary = remediationVerification?.summary ?? null;
  }
  recordTimelineEvent(session, {
    type: "patch_applied",
    summary: applyOutcome.summary,
    payload: {
      scope: "remediation_file",
      approvalId: approval.id,
      filePath: input.filePath,
      status: applyOutcome.status,
      conflictKind: applyOutcome.conflictKind ?? null
    },
    traceIds: [traceId],
    attemptNumber: applyAttempt.attemptNumber
  });
  updateAttempt(session, applyAttempt.attemptNumber, {
    status: applyOutcome.status === "applied" && (remediationVerification?.status === "fail" || remediationVerification?.status === "partial" || remediationVerification?.status === "blocked")
      ? "blocked"
      : applyOutcome.status === "applied"
        ? "applied"
        : "blocked",
    outcome: remediationVerification
      ? `${applyOutcome.summary} ${remediationVerification.summary}`
      : applyOutcome.summary,
    completedAt: nowIso(),
    traceIds: [traceId],
    remediationSummary: remediation?.summary,
    rePreviewSummary: session.latestResult.rePreviewResult?.summary,
    remediationVerificationHintSummary: remediationVerification?.verificationHintSummary,
    remediationVerificationSummary: remediationVerification?.summary,
    blockedReason: applyOutcome.status !== "applied"
      ? applyOutcome.reason
      : remediationVerification && !remediationVerification.resolved
        ? remediationVerification.summary
        : undefined
  });

  session.status = remediation?.unresolvedFiles.length ? "active" : "applied";
  session.updatedAt = nowIso();
  syncLatestResultRecentHistory(session);
  persistSessions("remediation-apply");
  return {
    session,
    applyOutcome
  };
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

  const approval = session.pendingApprovals.find((item) => item.status === "approved" && item.scope === "session_patch");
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
    const { refinementDecision, escalationDecision } = buildRefinementAndEscalationForStop(session, {
      workflow: session.latestResult?.workflowProfile.name ?? session.selectedWorkflowProfile ?? "investigation",
      reasonKind: session.status === "denied" ? "approval_denial" : "preview_only_stop",
      unifiedVerification: existingUnifiedVerification
    });
    const targetedRefinement = await buildVerificationAwareRefinementInput({
      workflow: session.latestResult?.workflowProfile.name ?? session.selectedWorkflowProfile ?? "investigation",
      repoPath: session.repoPath,
      entryFile: session.entryFile,
      reasonKind: session.status === "denied" ? "approval_denial" : "preview_only_stop",
      unifiedVerification: existingUnifiedVerification,
      executionTrace: session.latestResult?.executionTrace ?? null,
      contextTrace: session.latestResult?.contextTrace ?? null,
      timeline: session.timeline,
      attempts: session.attempts,
      toolGovernorAudit: session.governor.getAuditRecords(),
      patchPreview: session.latestResult?.patchPreview ?? null
    });
    updateLatestRefinementDecision(session, refinementDecision);
    updateLatestEscalationDecision(session, escalationDecision);
    updateLatestTargetedRefinement(session, targetedRefinement);
    updateLatestRetryStrategy(session, chooseRetryStrategy({
      workflow: session.latestResult?.workflowProfile.name ?? session.selectedWorkflowProfile ?? "investigation",
      reasonKind: session.status === "denied" ? "approval_denial" : "preview_only_stop"
    }));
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

  const attempt = findAttemptByTraceId(session, approval.traceId) ?? createAttempt(session, {
    trigger: "resume_apply",
    reason: `Resume requested for ${approval.patchFileCount > 1 ? `${approval.patchFileCount} files` : compactPath(approval.targetFilePath)}.`,
    traceIds: [approval.traceId]
  });
  recordTimelineEvent(session, {
    type: "session_resumed",
    summary: `Resume started for attempt ${attempt.attemptNumber}.`,
    payload: {
      approvalId: approval.id,
      filePath: approval.targetFilePath,
      fileCount: approval.patchFileCount
    },
    traceIds: [approval.traceId],
    attemptNumber: attempt.attemptNumber
  });

  const decision = session.governor.evaluateAction({
    traceId: approval.traceId,
    sessionId: session.id,
    action: getGovernorActionKey(approval)
  });

  const decisionTrace: ToolGovernorDecisionTrace = {
    traceId: decision.traceId,
    action: approval.action,
    risk: decision.risk,
    result: decision.result,
    reason: decision.reason
  };
  session.latestResult?.executionTrace?.toolDecisions.push(decisionTrace);
  session.latestResult = session.latestResult
    ? {
        ...session.latestResult,
        toolGovernorAudit: session.governor.getAuditRecords(),
        recentHistory: getRecentHistory(session)
      }
    : null;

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

  if (decision.result !== "auto-approved") {
    const { refinementDecision, escalationDecision } = buildRefinementAndEscalationForStop(session, {
      workflow: workflowProfile.name,
      reasonKind: "approval_denial"
    });
    const targetedRefinement = await buildVerificationAwareRefinementInput({
      workflow: workflowProfile.name,
      repoPath: session.repoPath,
      entryFile: session.entryFile,
      reasonKind: "approval_denial",
      executionTrace: session.latestResult?.executionTrace ?? null,
      contextTrace: session.latestResult?.contextTrace ?? null,
      timeline: session.timeline,
      attempts: session.attempts,
      toolGovernorAudit: session.governor.getAuditRecords(),
      patchPreview: session.latestResult?.patchPreview ?? null
    });
    updateLatestRefinementDecision(session, refinementDecision);
    updateLatestEscalationDecision(session, escalationDecision);
    updateLatestTargetedRefinement(session, targetedRefinement);
    updateLatestRetryStrategy(session, chooseRetryStrategy({
      workflow: workflowProfile.name,
      reasonKind: "approval_denial"
    }));
    updateAttempt(session, attempt.attemptNumber, {
      status: "blocked",
      outcome: "Resume blocked because policy did not auto-approve the action.",
      completedAt: nowIso(),
      traceIds: [decision.traceId],
      refinementSummary: refinementDecision.summary,
      refinementInputSummary: targetedRefinement?.refinementInputSummary,
      escalationSummary: escalationDecision.summary,
      blockedReason: escalationDecision.reason
    });
    const blockedUnifiedVerification = session.latestResult?.unifiedVerification ?? buildUnifiedVerificationResult({
      policyDecision: session.latestResult?.verificationPolicy ?? verificationPolicy,
      terminalVerification: session.latestResult?.verificationResult ?? null,
      browserVerification: session.latestResult?.browserVerificationResult ?? null
    });
    syncLatestResultRecentHistory(session);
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

  const patch = approval.patchPreview;
  const patchEntries = getPatchEntries(patch);
  if (patchEntries.length === 0) {
    return await buildRuntimeErrorResponse(session, {
      message: "Patch preview did not contain any file patches for apply.",
      reason: "Resume failed because patch preview did not contain any file patches.",
      approval,
      attemptNumber: attempt.attemptNumber,
      traceIds: [approval.traceId],
      verificationPolicy,
      retryReasonKind: "weak_patch_proposal"
    });
  }
  console.info("[session] apply patch attempt", {
    sessionId: session.id,
    fileCount: patchEntries.length,
    traceId: approval.traceId
  });
  const patchApplyResult = await applyPatchPreviewSafely({
    repoPath: session.repoPath,
    patchPreview: patch,
    traceId: approval.traceId
  });
  updateLatestPatchApplyResult(session, patchApplyResult);
  const remediation = buildPatchRemediationSummary({
    patchApplyResult,
    patchPreview: patch,
    rePreviewResult: session.latestResult?.rePreviewResult ?? null,
    pendingApprovals: session.pendingApprovals,
    previousRemediation: session.latestResult?.remediation ?? null
  });
  updateLatestRemediation(session, remediation);

  if (patchApplyResult.filesApplied.length === 0) {
    return await buildRuntimeErrorResponse(session, {
      message: "Safe apply refused every proposed file patch.",
      reason: patchApplyResult.summary,
      approval,
      attemptNumber: attempt.attemptNumber,
      traceIds: [approval.traceId],
      verificationPolicy,
      retryReasonKind: "weak_patch_proposal",
      patchApplyResult
    });
  }

  approval.status = "applied";
  approval.decidedAt = nowIso();
  session.status = "applied";
  session.updatedAt = approval.decidedAt;
  console.info("[session] apply patch outcome", {
    sessionId: session.id,
    fileCount: patchApplyResult.filesApplied.length,
    skippedCount: patchApplyResult.filesSkipped.length,
    partial: patchApplyResult.partial
  });
  recordTimelineEvent(session, {
    type: "patch_applied",
    summary: patchApplyResult.summary,
    payload: {
      approvalId: approval.id,
      filePath: approval.targetFilePath,
      filesApplied: patchApplyResult.filesApplied.length,
      filesSkipped: patchApplyResult.filesSkipped.length,
      partial: patchApplyResult.partial
    },
    traceIds: [approval.traceId],
    attemptNumber: attempt.attemptNumber
  });
  if (remediation) {
    recordTimelineEvent(session, {
      type: "remediation_suggested",
      summary: remediation.summary,
      payload: {
        unresolvedFiles: remediation.unresolvedFiles.length,
        rePreviewAvailable: remediation.rePreviewAvailable
      },
      traceIds: [approval.traceId],
      attemptNumber: attempt.attemptNumber
    });
    session.latestResult?.executionTrace?.controlModelDecisions.push({
      stage: "partial_conflict_remediation",
      selectedWorkflow: workflowProfile.name,
      summary: remediation.summary,
      rationale: remediation.remediationFiles.slice(0, 2).map((item) => item.suggestedNextStep)
    });
  }

  let verificationResult: VerificationResult | null = null;
  let browserVerificationResult: BrowserVerificationResult | null = null;

  if (!verificationCommand || verificationPolicy.terminal === "skipped") {
    verificationResult = null;
    recordTimelineEvent(session, {
      type: "terminal_verification_run",
      summary: verificationCommand
        ? "Terminal verification skipped by policy."
        : "No terminal verification command configured.",
      payload: {
        command: verificationCommand || null,
        requirement: verificationPolicy.terminal,
        ran: false
      },
      attemptNumber: attempt.attemptNumber
    });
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
      recordTimelineEvent(session, {
        type: "terminal_verification_run",
        summary: "Terminal verification blocked by policy.",
        payload: {
          command: verificationCommand,
          result: verificationDecision.result
        },
        traceIds: [verificationDecision.traceId],
        attemptNumber: attempt.attemptNumber
      });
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
      recordTimelineEvent(session, {
        type: "terminal_verification_run",
        summary: verificationResult.success
          ? `Terminal verification passed: ${truncateText(verificationResult.summary, 120)}`
          : `Terminal verification failed: ${truncateText(verificationResult.summary, 120)}`,
        payload: {
          command: verificationCommand,
          success: verificationResult.success,
          exitCode: verificationResult.exitCode,
          timedOut: verificationResult.timedOut
        },
        traceIds: [verificationTraceId],
        attemptNumber: attempt.attemptNumber
      });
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
        try {
          browserVerificationResult = await runBrowserVerification(runDecision.traceId, browserVerification);
        } catch (error) {
          return await buildRuntimeErrorResponse(session, {
            message: "Browser verification failed to execute.",
            reason: error instanceof Error
              ? `Browser verification runtime error: ${error.message}`
              : "Browser verification runtime error.",
            approval,
            attemptNumber: attempt.attemptNumber,
            traceIds: [runDecision.traceId],
            verificationPolicy,
            retryReasonKind: "failed_verification"
          });
        }
        recordTimelineEvent(session, {
          type: "browser_verification_run",
          summary: browserVerificationResult.success
            ? `Browser verification passed for ${browserVerification.url}.`
            : `Browser verification failed for ${browserVerification.url}.`,
          payload: {
            url: browserVerification.url,
            success: browserVerificationResult.success,
            status: browserVerificationResult.status
          },
          traceIds: [runDecision.traceId],
          attemptNumber: attempt.attemptNumber
        });
        console.info("[session] browser verification outcome", {
          sessionId: session.id,
          url: browserVerification.url,
          success: browserVerificationResult.success,
          status: browserVerificationResult.status
        });
      } else {
        recordTimelineEvent(session, {
          type: "browser_verification_run",
          summary: "Browser verification blocked by policy.",
          payload: {
            url: browserVerification.url,
            openResult: openDecision.result,
            inspectResult: inspectDecision.result,
            runResult: runDecision.result
          },
          traceIds: uniqueStrings([openDecision.traceId, inspectDecision.traceId, runDecision.traceId]),
          attemptNumber: attempt.attemptNumber
        });
      }
    } else {
      recordTimelineEvent(session, {
        type: "browser_verification_run",
        summary: "Browser verification blocked before page open.",
        payload: {
          url: browserVerification.url,
          openResult: openDecision.result
        },
        traceIds: [openDecision.traceId],
        attemptNumber: attempt.attemptNumber
      });
    }
  } else {
    recordTimelineEvent(session, {
      type: "browser_verification_run",
      summary: browserVerification?.url
        ? "Browser verification skipped by policy."
        : "No browser verification requested.",
      payload: {
        url: browserVerification?.url ?? null,
        requirement: verificationPolicy.browser,
        ran: false
      },
      attemptNumber: attempt.attemptNumber
    });
  }

  const unifiedVerification = buildUnifiedVerificationResult({
    policyDecision: verificationPolicy,
    terminalVerification: verificationResult,
    browserVerification: browserVerificationResult
  });
  const refinementReasonKind: ControlModelRefinementDecision["reasonKind"] = unifiedVerification.overallStatus === "fail"
    ? (browserVerificationResult && !browserVerificationResult.success
        ? "browser_verification_failed"
        : "terminal_verification_failed")
    : unifiedVerification.overallStatus === "partial"
      ? "partial_verification"
      : "none";
  const refinementDecision = recommendRefinement({
    workflow: workflowProfile.name,
    reasonKind: refinementReasonKind,
    hasExistingRefinementPass: true
  });
  const escalationDecision = decidePatchEscalation({
    workflow: workflowProfile.name,
    applyMode: workflowProfile.applyMode,
    patchConfidence: patch.confidence,
    unifiedVerification,
    refinementDecision
  });
  const targetedRefinement = await buildVerificationAwareRefinementInput({
    workflow: workflowProfile.name,
    repoPath: session.repoPath,
    entryFile: session.entryFile,
    reasonKind: refinementReasonKind,
    unifiedVerification,
    verificationResult,
    browserVerificationResult,
    executionTrace: session.latestResult?.executionTrace ?? null,
    contextTrace: session.latestResult?.contextTrace ?? null,
    timeline: session.timeline,
    attempts: session.attempts,
    toolGovernorAudit: session.governor.getAuditRecords(),
    patchPreview: patch
  });
  updateLatestRefinementDecision(session, refinementDecision);
  updateLatestEscalationDecision(session, escalationDecision);
  updateLatestTargetedRefinement(session, targetedRefinement);
  updateLatestRetryStrategy(session, chooseRetryStrategy({
    workflow: workflowProfile.name,
    reasonKind: unifiedVerification.overallStatus === "fail"
      ? "failed_verification"
      : unifiedVerification.overallStatus === "partial"
        ? "partial_verification"
      : !verificationCommand && verificationPolicy.terminal === "required"
        ? "verification_not_configured"
        : "completed",
    autonomyHints: session.latestResult?.controlModel?.autonomyHints
  }));
  recordTimelineEvent(session, {
    type: "verification_result_aggregated",
    summary: `Verification aggregated as ${unifiedVerification.overallStatus}.`,
    payload: {
      overallStatus: unifiedVerification.overallStatus,
      verificationDecision: unifiedVerification.verificationDecision,
      retry: session.latestResult?.controlModel?.retryStrategy?.summary ?? "No retry summary.",
      refinement: refinementDecision.summary,
      escalation: escalationDecision.summary
    },
    traceIds: unifiedVerification.traceIds,
    attemptNumber: attempt.attemptNumber
  });
  if (targetedRefinement) {
    recordTimelineEvent(session, {
      type: "refinement_input_selected",
      summary: targetedRefinement.refinementInputSummary,
      payload: {
        evidenceCount: targetedRefinement.selectedEvidence.length,
        implicatedFiles: targetedRefinement.implicatedFiles.join(", "),
        signals: targetedRefinement.selectedVerificationSignals.join(", "),
        localizedTargets: targetedRefinement.localizedTargets.length,
        localizedRanges: targetedRefinement.selectedRanges
          .map((range) => `${compactPath(range.filePath)}:${range.startLine ?? "?"}-${range.endLine ?? range.startLine ?? "?"}`)
          .join(", ")
      },
      traceIds: targetedRefinement.traceIds,
      attemptNumber: attempt.attemptNumber
    });
  }

  updateAttempt(session, attempt.attemptNumber, {
    status: unifiedVerification.overallStatus === "fail" ? "failed" : "applied",
    outcome: `${patchApplyResult.summary} Verification ${unifiedVerification.overallStatus}.`,
    completedAt: nowIso(),
    traceIds: uniqueStrings([
      approval.traceId,
      verificationResult?.trace.traceId ?? null,
      browserVerificationResult?.trace.traceId ?? null,
      ...unifiedVerification.traceIds
    ]),
    refinementSummary: refinementDecision.summary,
    refinementInputSummary: targetedRefinement?.refinementInputSummary,
    escalationSummary: escalationDecision.summary,
    remediationSummary: remediation?.summary,
    blockedReason: escalationDecision.blocked ? escalationDecision.reason : undefined
  });

  session.latestResult = session.latestResult
    ? {
        ...session.latestResult,
        workflowProfile,
        verificationPolicy,
        patchApplyResult,
        remediation,
        rePreviewResult: session.latestResult.rePreviewResult,
        verificationResult,
        browserVerificationResult,
        unifiedVerification,
        controlModel: {
          ...session.latestResult.controlModel,
          refinementDecision,
          escalationDecision,
          targetedRefinement
        },
        contextTrace: session.latestResult.contextTrace
          ? {
              ...session.latestResult.contextTrace,
              refinementDecision,
              escalationDecision,
              targetedRefinement,
              remediationSummary: remediation?.summary ?? session.latestResult.contextTrace.remediationSummary ?? null
            }
          : null,
        toolGovernorAudit: session.governor.getAuditRecords(),
        recentHistory: getRecentHistory(session)
      }
    : null;
  syncLatestResultRecentHistory(session);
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
    message: `${patchApplyResult.summary} ${commandMessage}; ${browserMessage}.`,
    verificationResult,
    browserVerificationResult,
    unifiedVerification
  };
}
