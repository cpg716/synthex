export interface ZedEditorContext {
  repoPath: string;
  currentFilePath?: string;
  selectedText?: string;
  openFilePaths?: string[];
}

export interface BrowserVerificationInput {
  url: string;
  timeoutMs?: number;
  maxContentChars?: number;
}

export type WorkflowKind =
  | "bugfix"
  | "refactor"
  | "feature"
  | "investigation"
  | "test_fix"
  | "review";

export interface WorkflowProfileShape {
  name: WorkflowKind;
  autonomyLevel: "conservative" | "balanced";
  applyMode: "preview_only" | "approval_gated";
  executionBudget: {
    maxSteps: 1 | 2;
    allowGrep: boolean;
    allowExtraFileRead: boolean;
  };
  verificationDefaults: {
    terminal: "required" | "optional" | "skipped";
    browser: "required" | "optional" | "skipped";
  };
  reasons: string[];
}

export interface ControlModelTaskClassificationShape {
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

export interface ContextPruningShape {
  maxFiles: number;
  maxSummaries: number;
  selectedFiles: string[];
  selectedSummaries: string[];
  droppedItems: string[];
  preferredSources: string[];
  rationale: string;
  summary: string;
}

export interface ControlModelAutonomyHintsShape {
  previewPreference: "preview_first" | "approval_gated";
  preferRepoIntelligence: boolean;
  preferGrep: boolean;
  preferVerificationMode: "minimal" | "terminal_first" | "browser_first" | "combined";
  retryBias: "tighten_context" | "refine_patch" | "stop";
  stopAfterPreview: boolean;
  rationale: string[];
  summary: string;
}

export interface ControlModelRetryStrategyShape {
  reasonKind:
    | "parsing_issue"
    | "insufficient_context"
    | "weak_patch_proposal"
    | "failed_verification"
    | "partial_verification"
    | "approval_denial"
    | "preview_only_stop"
    | "verification_not_configured"
    | "completed";
  strategy: "tighten_context" | "refine_patch" | "rerun_verification" | "stop";
  shouldRetry: boolean;
  nextStep: string;
  rationale: string;
  summary: string;
}

export interface ControlModelRefinementDecisionShape {
  reasonKind:
    | "weak_patch_preview"
    | "parsing_instability"
    | "terminal_verification_failed"
    | "browser_verification_failed"
    | "approval_denial"
    | "preview_only_stop"
    | "partial_verification"
    | "none";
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

export interface ControlModelPatchEscalationDecisionShape {
  decision: "keep_preview_only" | "allow_apply_after_approval" | "require_stronger_evidence" | "stop";
  reason: string;
  summary: string;
  requiresStrongerVerification: boolean;
  allowsApplyAfterApproval: boolean;
  blocked: boolean;
}

export interface TargetedRefinementEvidenceShape {
  kind: "terminal_command" | "terminal_output" | "browser_verification" | "verification_signal" | "implicated_file" | "context_pruning" | "patch_preview" | "history_signal" | "tool_governor" | "repo_hint" | "language_hint";
  source: "verification" | "trace" | "history" | "tool_governor" | "repo" | "language" | "patch";
  summary: string;
  traceIds: string[];
  filePaths: string[];
}

export interface LocalizedRefinementTargetShape {
  filePath: string;
  snippet: string;
  startLine: number | null;
  endLine: number | null;
  approximate: boolean;
  confidence: number;
  summary: string;
  evidenceKinds: TargetedRefinementEvidenceShape["kind"][];
}

export interface LocalizedSnippetSelectionShape {
  filePath: string;
  snippet: string;
  startLine: number | null;
  endLine: number | null;
  approximate: boolean;
}

export interface LocalizedRangeSelectionShape {
  filePath: string;
  startLine: number | null;
  endLine: number | null;
  approximate: boolean;
  reason: string;
}

export interface EvidenceToSnippetLinkShape {
  evidenceKind: TargetedRefinementEvidenceShape["kind"];
  filePath: string;
  startLine: number | null;
  endLine: number | null;
  summary: string;
}

export interface TargetedRefinementInputBundleShape {
  reasonKind: "weak_patch_preview" | "parsing_instability" | "terminal_verification_failed" | "browser_verification_failed" | "approval_denial" | "preview_only_stop" | "partial_verification" | "none";
  refinementInputSummary: string;
  selectedEvidence: TargetedRefinementEvidenceShape[];
  implicatedFiles: string[];
  localizedTargets: LocalizedRefinementTargetShape[];
  selectedSnippets: LocalizedSnippetSelectionShape[];
  selectedRanges: LocalizedRangeSelectionShape[];
  evidenceToSnippetLinks: EvidenceToSnippetLinkShape[];
  selectedVerificationSignals: string[];
  localizationSummary: string;
  refinementContextSummary: string;
  traceIds: string[];
}

export interface ControlModelDecisionSummaryShape {
  selectedWorkflow: WorkflowKind;
  classification: ControlModelTaskClassificationShape;
  promptShape: ControlModelPromptShape;
  contextPruning: ContextPruningShape | null;
  autonomyHints: ControlModelAutonomyHintsShape;
  retryStrategy: ControlModelRetryStrategyShape | null;
  refinementDecision: ControlModelRefinementDecisionShape | null;
  escalationDecision: ControlModelPatchEscalationDecisionShape | null;
  targetedRefinement: TargetedRefinementInputBundleShape | null;
}

export interface VerificationPolicyShape {
  workflow: WorkflowKind;
  terminal: "required" | "optional" | "skipped";
  browser: "required" | "optional" | "skipped";
  applyMode: "preview_only" | "approval_gated";
  autonomyLevel: "conservative" | "balanced";
  reasons: string[];
}

export interface UnifiedVerificationShape {
  overallStatus: "pass" | "fail" | "partial" | "not_run";
  verificationDecision: "verified" | "failed" | "incomplete" | "not_run";
  policyDecision: VerificationPolicyShape;
  terminal: {
    ran: boolean;
    requirement: "required" | "optional" | "skipped";
    status: "pass" | "fail" | "not_run" | "skipped";
    summary: string;
    traceId: string | null;
    source: "terminal" | "browser";
  } | null;
  browser: {
    ran: boolean;
    requirement: "required" | "optional" | "skipped";
    status: "pass" | "fail" | "not_run" | "skipped";
    summary: string;
    traceId: string | null;
    source: "terminal" | "browser";
  } | null;
  reasons: string[];
  summary: string;
  traceIds: string[];
  sourceReferences: string[];
  source: "verification-policy-v1";
}

export interface TaskPlanShape {
  summary: string;
  assumptions: string[];
  candidateFiles: string[];
  steps: string[];
  risks: string[];
  confidence: number;
}

export interface PatchPreviewShape {
  filePath: string;
  beforeSnippet: string;
  afterSnippet: string;
  rationale: string;
  confidence: number;
  summary?: string;
  fileCount?: number;
  totalLineDelta?: number;
  diffMetadata?: {
    beforeLength: number;
    afterLength: number;
    beforeLines: number;
    afterLines: number;
    lineDelta: number;
  };
  filePatches?: Array<{
    filePath: string;
    beforeSnippet: string;
    afterSnippet: string;
    rationale: string;
    confidence: number;
    diffMetadata?: {
      beforeLength: number;
      afterLength: number;
      beforeLines: number;
      afterLines: number;
      lineDelta: number;
    };
  }>;
}

export interface PatchApplyResultShape {
  filesAttempted: string[];
  filesApplied: string[];
  filesSkipped: string[];
  conflicts: Array<{
    filePath: string;
    kind: "outside_repo" | "invalid_anchor" | "missing_anchor" | "ambiguous_anchor" | "duplicate_target" | "read_failed" | "write_failed" | "low_confidence";
    reason: string;
  }>;
  results: Array<{
    filePath: string;
    status: "applied" | "skipped" | "conflict";
    matchCount: number | null;
    reason: string;
    confidence: number;
    conflictKind?: "outside_repo" | "invalid_anchor" | "missing_anchor" | "ambiguous_anchor" | "duplicate_target" | "read_failed" | "write_failed" | "low_confidence";
  }>;
  summary: string;
  partial: boolean;
  traceId: string;
  source: "patch-apply-v1";
}

export interface PatchRemediationFileShape {
  filePath: string;
  conflictKind: "outside_repo" | "invalid_anchor" | "missing_anchor" | "ambiguous_anchor" | "duplicate_target" | "read_failed" | "write_failed" | "low_confidence" | null;
  refusalReason: string;
  explanation: string;
  suggestedNextStep: string;
  rePreviewAllowed: boolean;
  evidenceSummary?: string;
  followUp: PatchRemediationFollowUpShape;
}

export interface PatchRemediationSummaryShape {
  filesApplied: string[];
  unresolvedFiles: string[];
  summary: string;
  remediationFiles: PatchRemediationFileShape[];
  rePreviewAvailable: boolean;
  rePreviewReason: string | null;
  source: "patch-remediation-v1";
}

export interface PatchRePreviewResultShape {
  targetFilePaths: string[];
  patchPreview: PatchPreviewShape;
  summary: string;
  traceId: string;
  source: "patch-repreview-v1";
}

export interface PatchRemediationApprovalStateShape {
  approvalId: string | null;
  status: "not_requested" | "pending" | "approved" | "denied" | "cancelled" | "applied";
  allowed: boolean;
  action: "write_file_remediation";
  summary: string;
  source: "patch-remediation-approval-v1";
}

export interface PatchRemediationApplyOutcomeShape {
  filePath: string;
  status: "applied" | "skipped" | "conflict" | "blocked";
  summary: string;
  reason: string;
  confidence: number | null;
  conflictKind?: "outside_repo" | "invalid_anchor" | "missing_anchor" | "ambiguous_anchor" | "duplicate_target" | "read_failed" | "write_failed" | "low_confidence";
  traceId: string;
  source: "patch-remediation-apply-v1";
}

export interface PatchRemediationVerificationShape {
  filePath: string;
  selectedMode: "terminal" | "browser" | "not_available";
  modesUsed: Array<"terminal" | "browser">;
  attempted: boolean;
  status: "pass" | "fail" | "partial" | "blocked" | "not_available";
  summary: string;
  evidenceSummary?: string;
  selectedVerificationHints: {
    filePath: string;
    fileLanguage: string;
    workspaceScope: string | null;
    suggestedModes: Array<"terminal" | "browser">;
    uiVerificationPreference: "browser_preferred" | "terminal_preferred" | "not_suggested";
    likelyTestCommand: string | null;
    likelyLintCommand: string | null;
    likelyTypecheckCommand: string | null;
    selectedTerminalCommand: string | null;
    relatedFiles: string[];
    confidence: number;
    summary: string;
    rationale: string[];
    source: "patch-remediation-verification-hints-v1";
  } | null;
  verificationHintSummary?: string;
  selectionReason?: string;
  resolved: boolean;
  terminalCommand?: string;
  terminalTraceId?: string | null;
  browserUrl?: string | null;
  browserTraceId?: string | null;
  source: "patch-remediation-verification-v1";
}

export interface PatchRemediationFollowUpShape {
  filePath: string;
  sourcePatch: {
    filePath: string;
    beforeSnippet: string;
    afterSnippet: string;
    rationale: string;
    confidence: number;
    diffMetadata?: {
      beforeLength: number;
      afterLength: number;
      beforeLines: number;
      afterLines: number;
      lineDelta: number;
    };
  } | null;
  approval: PatchRemediationApprovalStateShape;
  secondApplyAllowed: boolean;
  applyOutcome: PatchRemediationApplyOutcomeShape | null;
  verification: PatchRemediationVerificationShape | null;
  resolved: boolean;
  rationale: string;
}

export interface ToolDecisionShape {
  traceId: string;
  action: string;
  risk: "safe" | "moderate" | "risky" | "destructive";
  result: "auto-approved" | "requires-approval" | "denied" | "cancelled";
  reason: string;
}

export interface ExecutionTraceShape {
  traceId: string;
  stepsAttempted: string[];
  repoIntelligenceQuery: string | null;
  grepUsed: boolean;
  grepQuery: string | null;
  extraFileRead: string | null;
  selectedContextSources: string[];
  toolDecisions: ToolDecisionShape[];
  controlModelDecisions: Array<{
    stage: "task_classification" | "prompt_shape" | "workflow_autonomy" | "context_pruning" | "retry_strategy" | "refinement_decision" | "targeted_refinement" | "precision_localization" | "patch_escalation" | "partial_conflict_remediation" | "repreview_generation" | "remediation_reapproval" | "remediation_second_apply" | "remediation_verification_hints" | "remediation_reverification";
    summary: string;
    rationale: string[];
    selectedWorkflow?: WorkflowKind;
    nextStep?: string;
  }>;
  targetedRefinement: TargetedRefinementInputBundleShape | null;
}

export interface ContextTraceShape {
  contextSources: string[];
  repoIntelligenceContext: string;
  languageHintContext: string;
  grepContext: string;
  additionalFileContext: string;
  contextPruning: ContextPruningShape | null;
  refinementDecision: ControlModelRefinementDecisionShape | null;
  escalationDecision: ControlModelPatchEscalationDecisionShape | null;
  targetedRefinement: TargetedRefinementInputBundleShape | null;
  remediationSummary?: string | null;
  rePreviewSummary?: string | null;
  remediationVerificationHintSummary?: string | null;
  remediationVerificationSummary?: string | null;
}

export interface TerminalVerificationShape {
  command: string;
  cwd: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  success: boolean;
  summary: string;
  trace: {
    traceId: string;
    action: string;
    outputTruncated: boolean;
    durationMs: number;
  };
}

export interface BrowserVerificationShape {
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
  trace: {
    traceId: string;
    action: string;
    outputTruncated: boolean;
    durationMs: number;
  };
}

export interface PendingApprovalShape {
  id: string;
  action: "write_file" | "write_file_remediation";
  scope?: "session_patch" | "remediation_file";
  status: "pending" | "approved" | "denied" | "cancelled" | "applied";
  reason: string;
  traceId: string;
  targetFilePath: string;
  targetFilePaths?: string[];
  patchFileCount?: number;
  remediationFilePath?: string;
  createdAt: string;
}

export interface SessionTimelineEventShape {
  id: string;
  sessionId: string;
  timestamp: string;
  type:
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
  summary: string;
  payload: Record<string, string | number | boolean | null>;
  traceIds: string[];
  attemptNumber?: number;
  source: "session-history-v1";
}

export interface SessionAttemptShape {
  id: string;
  sessionId: string;
  attemptNumber: number;
  trigger: string;
  reason: string;
  status: "planned" | "awaiting_approval" | "ready_to_resume" | "preview_only" | "applied" | "blocked" | "failed";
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

export interface SessionRecentHistoryShape {
  timeline: SessionTimelineEventShape[];
  attempts: SessionAttemptShape[];
}

export interface AgentPlanResponse {
  sessionId: string;
  sessionStatus: string;
  workflowProfile: WorkflowProfileShape;
  verificationPolicy: VerificationPolicyShape;
  unifiedVerification: UnifiedVerificationShape;
  classification?: ControlModelTaskClassificationShape;
  promptShape?: ControlModelPromptShape;
  targetedRefinement?: TargetedRefinementInputBundleShape | null;
  controlModel?: ControlModelDecisionSummaryShape;
  refinementDecision?: ControlModelRefinementDecisionShape | null;
  escalationDecision?: ControlModelPatchEscalationDecisionShape | null;
  refinementInputSummary?: string | null;
  selectedEvidence?: TargetedRefinementEvidenceShape[];
  implicatedFiles?: string[];
  localizedTargets?: LocalizedRefinementTargetShape[];
  selectedSnippets?: LocalizedSnippetSelectionShape[];
  selectedRanges?: LocalizedRangeSelectionShape[];
  evidenceToSnippetLinks?: EvidenceToSnippetLinkShape[];
  selectedVerificationSignals?: string[];
  localizationSummary?: string | null;
  refinementContextSummary?: string | null;
  refinementAttempted?: boolean;
  moreActionBlocked?: boolean;
  remediation?: PatchRemediationSummaryShape | null;
  remediationSummary?: string | null;
  remediationFiles?: PatchRemediationFileShape[];
  rePreviewAvailable?: boolean;
  rePreviewResult?: PatchRePreviewResultShape | null;
  plan: TaskPlanShape;
  patchPreview: PatchPreviewShape | null;
  patchApplyResult?: PatchApplyResultShape | null;
  verificationResult: TerminalVerificationShape | null;
  browserVerificationResult: BrowserVerificationShape | null;
  executionTrace: ExecutionTraceShape | null;
  contextTrace: ContextTraceShape | null;
  toolGovernorAudit: unknown[];
  pendingApproval: PendingApprovalShape | null;
  recentHistory: SessionRecentHistoryShape;
}

export interface AgentSessionApprovalsResponse {
  sessionId: string;
  status: string;
  pendingApprovals: PendingApprovalShape[];
}

export interface AgentResumeResponse {
  sessionId: string;
  status: string;
  applied: boolean;
  message: string;
  workflowProfile: WorkflowProfileShape | null;
  targetedRefinement?: TargetedRefinementInputBundleShape | null;
  controlModel?: ControlModelDecisionSummaryShape | null;
  refinementDecision?: ControlModelRefinementDecisionShape | null;
  escalationDecision?: ControlModelPatchEscalationDecisionShape | null;
  refinementInputSummary?: string | null;
  selectedEvidence?: TargetedRefinementEvidenceShape[];
  implicatedFiles?: string[];
  localizedTargets?: LocalizedRefinementTargetShape[];
  selectedSnippets?: LocalizedSnippetSelectionShape[];
  selectedRanges?: LocalizedRangeSelectionShape[];
  evidenceToSnippetLinks?: EvidenceToSnippetLinkShape[];
  selectedVerificationSignals?: string[];
  localizationSummary?: string | null;
  refinementContextSummary?: string | null;
  refinementAttempted?: boolean;
  moreActionBlocked?: boolean;
  remediation?: PatchRemediationSummaryShape | null;
  remediationSummary?: string | null;
  remediationFiles?: PatchRemediationFileShape[];
  rePreviewAvailable?: boolean;
  rePreviewResult?: PatchRePreviewResultShape | null;
  unifiedVerification: UnifiedVerificationShape;
  patchApplyResult?: PatchApplyResultShape | null;
  verificationResult: TerminalVerificationShape | null;
  browserVerificationResult: BrowserVerificationShape | null;
  pendingApprovals: PendingApprovalShape[];
  latestResult: Omit<AgentPlanResponse, "sessionId" | "sessionStatus" | "pendingApproval"> | null;
  recentHistory: SessionRecentHistoryShape;
}

export interface AgentLatestSessionResponse {
  sessionId: string;
  status: string;
  workflowProfile?: WorkflowProfileShape | null;
  targetedRefinement?: TargetedRefinementInputBundleShape | null;
  controlModel?: ControlModelDecisionSummaryShape | null;
  refinementDecision?: ControlModelRefinementDecisionShape | null;
  escalationDecision?: ControlModelPatchEscalationDecisionShape | null;
  refinementInputSummary?: string | null;
  selectedEvidence?: TargetedRefinementEvidenceShape[];
  implicatedFiles?: string[];
  localizedTargets?: LocalizedRefinementTargetShape[];
  selectedSnippets?: LocalizedSnippetSelectionShape[];
  selectedRanges?: LocalizedRangeSelectionShape[];
  evidenceToSnippetLinks?: EvidenceToSnippetLinkShape[];
  selectedVerificationSignals?: string[];
  localizationSummary?: string | null;
  refinementContextSummary?: string | null;
  refinementAttempted?: boolean;
  moreActionBlocked?: boolean;
  remediation?: PatchRemediationSummaryShape | null;
  remediationSummary?: string | null;
  remediationFiles?: PatchRemediationFileShape[];
  rePreviewAvailable?: boolean;
  rePreviewResult?: PatchRePreviewResultShape | null;
  unifiedVerification?: UnifiedVerificationShape | null;
  patchApplyResult?: PatchApplyResultShape | null;
  latestResult: AgentResumeResponse["latestResult"];
  pendingApprovals: PendingApprovalShape[];
  recentHistory?: SessionRecentHistoryShape;
}

export interface ZedTaskRequest {
  sessionId?: string;
  task: string;
  workflowProfile?: WorkflowKind;
  editorContext: ZedEditorContext;
  verificationCommand?: string;
  browserVerification?: BrowserVerificationInput;
}

export interface ZedSessionStartResult {
  sessionId: string;
  sessionStatus: string;
  workflowProfile: WorkflowProfileShape;
  verificationPolicy: VerificationPolicyShape;
  unifiedVerification: UnifiedVerificationShape;
  presentation: ZedResultPresentationShape;
  targetedRefinement?: TargetedRefinementInputBundleShape | null;
  controlModel?: ControlModelDecisionSummaryShape;
  refinementDecision?: ControlModelRefinementDecisionShape | null;
  escalationDecision?: ControlModelPatchEscalationDecisionShape | null;
  refinementInputSummary?: string | null;
  selectedEvidence?: TargetedRefinementEvidenceShape[];
  implicatedFiles?: string[];
  localizedTargets?: LocalizedRefinementTargetShape[];
  selectedSnippets?: LocalizedSnippetSelectionShape[];
  selectedRanges?: LocalizedRangeSelectionShape[];
  evidenceToSnippetLinks?: EvidenceToSnippetLinkShape[];
  selectedVerificationSignals?: string[];
  localizationSummary?: string | null;
  refinementContextSummary?: string | null;
  refinementAttempted?: boolean;
  moreActionBlocked?: boolean;
  remediation?: PatchRemediationSummaryShape | null;
  remediationSummary?: string | null;
  remediationFiles?: PatchRemediationFileShape[];
  rePreviewAvailable?: boolean;
  rePreviewResult?: PatchRePreviewResultShape | null;
  plan: TaskPlanShape;
  patchPreview: PatchPreviewShape | null;
  patchApplyResult?: PatchApplyResultShape | null;
  executionTrace: ExecutionTraceShape | null;
  contextTrace: ContextTraceShape | null;
  toolGovernorAudit: unknown[];
  terminalVerification: TerminalVerificationShape | null;
  browserVerification: BrowserVerificationShape | null;
  pendingApproval: PendingApprovalShape | null;
  recentHistory: SessionRecentHistoryShape;
}

export interface ZedResumeResult {
  sessionId: string;
  status: string;
  applied: boolean;
  message: string;
  workflowProfile: WorkflowProfileShape | null;
  presentation: ZedResultPresentationShape;
  targetedRefinement?: TargetedRefinementInputBundleShape | null;
  controlModel?: ControlModelDecisionSummaryShape | null;
  refinementDecision?: ControlModelRefinementDecisionShape | null;
  escalationDecision?: ControlModelPatchEscalationDecisionShape | null;
  refinementInputSummary?: string | null;
  selectedEvidence?: TargetedRefinementEvidenceShape[];
  implicatedFiles?: string[];
  localizedTargets?: LocalizedRefinementTargetShape[];
  selectedSnippets?: LocalizedSnippetSelectionShape[];
  selectedRanges?: LocalizedRangeSelectionShape[];
  evidenceToSnippetLinks?: EvidenceToSnippetLinkShape[];
  selectedVerificationSignals?: string[];
  localizationSummary?: string | null;
  refinementContextSummary?: string | null;
  refinementAttempted?: boolean;
  moreActionBlocked?: boolean;
  remediation?: PatchRemediationSummaryShape | null;
  remediationSummary?: string | null;
  remediationFiles?: PatchRemediationFileShape[];
  rePreviewAvailable?: boolean;
  rePreviewResult?: PatchRePreviewResultShape | null;
  unifiedVerification: UnifiedVerificationShape;
  patchApplyResult?: PatchApplyResultShape | null;
  pendingApprovals: PendingApprovalShape[];
  terminalVerification: TerminalVerificationShape | null;
  browserVerification: BrowserVerificationShape | null;
  latest: Omit<ZedSessionStartResult, "sessionId" | "sessionStatus" | "pendingApproval"> | null;
  recentHistory: SessionRecentHistoryShape;
}

export interface ZedResultPresentationShape {
  overview: {
    headline: string;
    statusTone: "neutral" | "info" | "success" | "warning" | "danger";
    workflowLabel: string;
    verificationLabel: string;
    approvalLabel: string;
    remediationLabel: string;
  };
  workflow: {
    profile: WorkflowKind | null;
    autonomyLevel: WorkflowProfileShape["autonomyLevel"] | null;
    applyMode: WorkflowProfileShape["applyMode"] | null;
    summary: string;
    blocked: boolean;
  };
  verification: {
    status: UnifiedVerificationShape["overallStatus"];
    summary: string;
    selectedMode: "terminal" | "browser" | "not_available" | "mixed" | "unknown";
    rationale: string;
    actionable: boolean;
  };
  apply: {
    status: "not_started" | "applied" | "partial" | "blocked";
    summary: string;
    appliedCount: number;
    skippedCount: number;
    unresolvedCount: number;
    resolvedRemediationCount: number;
    nextAction: string;
  };
  history: {
    attemptCount: number;
    timelineEventCount: number;
    approvalEventCount: number;
    remediationEventCount: number;
    verificationEventCount: number;
    latestEventSummary: string | null;
    latestAttemptOutcome: string | null;
    drilldown: {
      categories: Array<{
        key: "approval" | "verification" | "apply" | "remediation" | "refinement" | "session";
        count: number;
      }>;
      attemptNumbers: number[];
      notableFiles: string[];
      recommendedCategory: "approval" | "verification" | "apply" | "remediation" | "refinement" | "session" | "all";
      jumpTargets: Array<{
        key: "verification" | "remediation" | "execution_trace" | "context_trace" | "audit";
        label: string;
      }>;
    };
  };
}

export type ZedRuntimeRequest =
  | {
      requestId: string;
      type: "initialize";
      payload: {
        host?: string;
        protocolVersion?: string;
      };
    }
  | {
      requestId: string;
      type: "start_task";
      payload: ZedTaskRequest;
    }
  | {
      requestId: string;
      type: "continue_task";
      payload: ZedTaskRequest;
    }
  | {
      requestId: string;
      type: "list_approvals";
      payload: {
        sessionId?: string;
      };
    }
  | {
      requestId: string;
      type: "decide_approval";
      payload: {
        sessionId?: string;
        approvalId: string;
        decision: "approve" | "deny" | "cancel";
      };
    }
  | {
      requestId: string;
      type: "resume_session";
      payload: {
        sessionId?: string;
        verificationCommand?: string;
        browserVerification?: BrowserVerificationInput;
      };
    }
  | {
      requestId: string;
      type: "get_latest_session_result";
      payload: {
        sessionId?: string;
        repoPath?: string;
      };
    };

export interface ZedRuntimeError {
  code:
    | "UNKNOWN_REQUEST_TYPE"
    | "MALFORMED_REQUEST_ENVELOPE"
    | "MISSING_SESSION_ID"
    | "APPROVAL_MISMATCH"
    | "BRIDGE_FAILURE"
    | "MALFORMED_BRIDGE_RESPONSE";
  message: string;
  details?: unknown;
}

export type ZedRuntimeResponse =
  | {
      ok: true;
      requestId: string;
      type: ZedRuntimeRequest["type"];
      data: unknown;
    }
  | {
      ok: false;
      requestId: string;
      type: ZedRuntimeRequest["type"];
      error: ZedRuntimeError;
    };

export type ZedRuntimeEvent =
  | {
      type: "task_accepted";
      requestId: string;
      sessionId?: string;
      detail?: string;
    }
  | {
      type: "task_running";
      requestId: string;
      sessionId?: string;
      detail?: string;
    }
  | {
      type: "mapped_result_available";
      requestId: string;
      sessionId: string;
      detail?: string;
    }
  | {
      type: "pending_approval_available";
      requestId: string;
      sessionId: string;
      detail?: string;
    }
  | {
      type: "resumed_result_available";
      requestId: string;
      sessionId: string;
      detail?: string;
    }
  | {
      type: "runtime_error";
      requestId: string;
      error: ZedRuntimeError;
    };

export type AcpIoOutboundMessage =
  | {
      protocol: "acp-stdio-v1";
      kind: "startup";
      adapter: string;
      version: string;
      timestamp: string;
      detail: string;
    }
  | {
      protocol: "acp-stdio-v1";
      kind: "event";
      event: ZedRuntimeEvent;
      timestamp: string;
    }
  | {
      protocol: "acp-stdio-v1";
      kind: "response";
      response: ZedRuntimeResponse;
      timestamp: string;
    }
  | {
      protocol: "acp-stdio-v1";
      kind: "transport_error";
      error: {
        code: "TRANSPORT_PARSE_FAILURE" | "TRANSPORT_PROCESSING_FAILURE";
        message: string;
        inputSnippet?: string;
      };
      timestamp: string;
    };
