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
  | "partial_verification"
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

export type RefinementReasonKind =
  | "weak_patch_preview"
  | "parsing_instability"
  | "terminal_verification_failed"
  | "browser_verification_failed"
  | "approval_denial"
  | "preview_only_stop"
  | "partial_verification"
  | "none";

export interface ControlModelRefinementDecision {
  reasonKind: RefinementReasonKind;
  strategy:
    | "retry_with_tighter_context"
    | "retry_with_reduced_context"
    | "prefer_repo_intel"
    | "prefer_grep"
    | "remain_preview_only"
    | "require_stronger_verification"
    | "stop";
  shouldRetry: boolean;
  shouldAttemptRefinement: boolean;
  attempted: boolean;
  maxRefinementPasses: 1;
  contextMode: "preserve" | "tighter" | "reduced";
  toolPreference: "preserve" | "prefer_repo_intel" | "prefer_grep";
  autonomyChange: "preserve" | "deescalate" | "verification_escalation";
  moreActionRecommended: boolean;
  blocked: boolean;
  rationale: string;
  nextStep: string;
  summary: string;
}

export interface ControlModelPatchEscalationDecision {
  decision:
    | "keep_preview_only"
    | "allow_apply_after_approval"
    | "require_stronger_evidence"
    | "stop";
  reason: string;
  summary: string;
  requiresStrongerVerification: boolean;
  allowsApplyAfterApproval: boolean;
  blocked: boolean;
}

export type TargetedRefinementEvidenceKind =
  | "terminal_command"
  | "terminal_output"
  | "browser_verification"
  | "verification_signal"
  | "implicated_file"
  | "context_pruning"
  | "patch_preview"
  | "history_signal"
  | "tool_governor"
  | "repo_hint"
  | "language_hint";

export interface TargetedRefinementEvidence {
  kind: TargetedRefinementEvidenceKind;
  source: "verification" | "trace" | "history" | "tool_governor" | "repo" | "language" | "patch";
  summary: string;
  traceIds: string[];
  filePaths: string[];
}

export interface LocalizedRefinementTarget {
  filePath: string;
  snippet: string;
  startLine: number | null;
  endLine: number | null;
  approximate: boolean;
  confidence: number;
  summary: string;
  evidenceKinds: TargetedRefinementEvidenceKind[];
}

export interface LocalizedSnippetSelection {
  filePath: string;
  snippet: string;
  startLine: number | null;
  endLine: number | null;
  approximate: boolean;
}

export interface LocalizedRangeSelection {
  filePath: string;
  startLine: number | null;
  endLine: number | null;
  approximate: boolean;
  reason: string;
}

export interface EvidenceToSnippetLink {
  evidenceKind: TargetedRefinementEvidenceKind;
  filePath: string;
  startLine: number | null;
  endLine: number | null;
  summary: string;
}

export interface TargetedRefinementInputBundle {
  reasonKind: RefinementReasonKind;
  refinementInputSummary: string;
  selectedEvidence: TargetedRefinementEvidence[];
  implicatedFiles: string[];
  localizedTargets: LocalizedRefinementTarget[];
  selectedSnippets: LocalizedSnippetSelection[];
  selectedRanges: LocalizedRangeSelection[];
  evidenceToSnippetLinks: EvidenceToSnippetLink[];
  selectedVerificationSignals: string[];
  localizationSummary: string;
  refinementContextSummary: string;
  traceIds: string[];
}

export interface ControlModelDecisionSummary {
  selectedWorkflow: WorkflowKind;
  classification: ControlModelTaskClassification;
  promptShape: ControlModelPromptShape;
  contextPruning: ContextPruneResult | null;
  autonomyHints: ControlModelAutonomyHints;
  retryStrategy: ControlModelRetryStrategy | null;
  refinementDecision: ControlModelRefinementDecision | null;
  escalationDecision: ControlModelPatchEscalationDecision | null;
  targetedRefinement: TargetedRefinementInputBundle | null;
}
