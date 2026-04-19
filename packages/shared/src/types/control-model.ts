export type WorkflowKind =
  | "bugfix"
  | "refactor"
  | "feature"
  | "investigation"
  | "test_fix"
  | "review";

export interface ControlModelTaskClassification {
  workflow: WorkflowKind;
  confidence: number;
  rationale: string;
}

export interface ControlModelPromptShape {
  rewrittenTask: string;
  constraints: string[];
  likelyTargets: string[];
  suggestedTools: string[];
}

export interface ContextPruneResult {
  maxFiles: number;
  maxSummaries: number;
  selectedFiles: string[];
  selectedSummaries: string[];
  droppedItems: string[];
  preferredSources: string[];
  rationale: string;
  summary: string;
}

export interface ControlModelAutonomyHints {
  previewPreference: "preview_first" | "approval_gated";
  preferRepoIntelligence: boolean;
  preferGrep: boolean;
  preferVerificationMode: "minimal" | "terminal_first" | "browser_first" | "combined";
  retryBias: "tighten_context" | "refine_patch" | "stop";
  stopAfterPreview: boolean;
  rationale: string[];
  summary: string;
}

export type RetryReasonKind =
  | "parsing_issue"
  | "insufficient_context"
  | "weak_patch_proposal"
  | "failed_verification"
  | "approval_denial"
  | "preview_only_stop"
  | "verification_not_configured"
  | "completed";

export interface ControlModelRetryStrategy {
  reasonKind: RetryReasonKind;
  strategy: "tighten_context" | "refine_patch" | "rerun_verification" | "stop";
  shouldRetry: boolean;
  nextStep: string;
  rationale: string;
  summary: string;
}

export interface ControlModelDecisionSummary {
  selectedWorkflow: WorkflowKind;
  classification: ControlModelTaskClassification;
  promptShape: ControlModelPromptShape;
  contextPruning: ContextPruneResult | null;
  autonomyHints: ControlModelAutonomyHints;
  retryStrategy: ControlModelRetryStrategy | null;
}
