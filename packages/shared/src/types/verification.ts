import type { WorkflowKind } from "./control-model.js";

export interface VerificationTraceMetadata {
  traceId: string;
  action: string;
  outputTruncated: boolean;
  durationMs: number;
}

export interface VerificationResult {
  command: string;
  cwd: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  success: boolean;
  summary: string;
  trace: VerificationTraceMetadata;
}

export interface BrowserVerificationInput {
  url: string;
  timeoutMs?: number;
  maxContentChars?: number;
}

export interface BrowserVerificationResult {
  url: string;
  finalUrl: string;
  status: number | null;
  success: boolean;
  title: string | null;
  pageStateSummary: string;
  pageState: {
    headings: string[];
    links: string[];
    textSnippet: string;
  };
  error: string | null;
  trace: VerificationTraceMetadata;
}

export type VerificationRequirement = "required" | "optional" | "skipped";
export type UnifiedVerificationStatus = "pass" | "fail" | "partial" | "not_run";
export type UnifiedVerificationDecision = "verified" | "failed" | "incomplete" | "not_run";
export type WorkflowAutonomyLevel = "conservative" | "balanced";
export type WorkflowApplyMode = "preview_only" | "approval_gated";

export interface WorkflowProfile {
  name: WorkflowKind;
  autonomyLevel: WorkflowAutonomyLevel;
  applyMode: WorkflowApplyMode;
  executionBudget: {
    maxSteps: 1 | 2;
    allowGrep: boolean;
    allowExtraFileRead: boolean;
  };
  verificationDefaults: {
    terminal: VerificationRequirement;
    browser: VerificationRequirement;
  };
  reasons: string[];
}

export interface VerificationPolicyDecision {
  workflow: WorkflowKind;
  terminal: VerificationRequirement;
  browser: VerificationRequirement;
  applyMode: WorkflowApplyMode;
  autonomyLevel: WorkflowAutonomyLevel;
  reasons: string[];
}

export interface UnifiedVerificationStep {
  ran: boolean;
  requirement: VerificationRequirement;
  status: "pass" | "fail" | "not_run" | "skipped";
  summary: string;
  traceId: string | null;
  source: "terminal" | "browser";
}

export interface UnifiedVerificationResult {
  overallStatus: UnifiedVerificationStatus;
  verificationDecision: UnifiedVerificationDecision;
  policyDecision: VerificationPolicyDecision;
  terminal: UnifiedVerificationStep | null;
  browser: UnifiedVerificationStep | null;
  reasons: string[];
  summary: string;
  traceIds: string[];
  sourceReferences: string[];
  source: "verification-policy-v1";
}
