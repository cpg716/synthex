export interface PlanResponse {
  sessionId?: string;
  sessionStatus?: string;
  workflowProfile?: {
    name: "bugfix" | "refactor" | "feature" | "investigation" | "test_fix" | "review";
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
  };
  verificationPolicy?: {
    workflow: "bugfix" | "refactor" | "feature" | "investigation" | "test_fix" | "review";
    terminal: "required" | "optional" | "skipped";
    browser: "required" | "optional" | "skipped";
    applyMode: "preview_only" | "approval_gated";
    autonomyLevel: "conservative" | "balanced";
    reasons: string[];
  };
  unifiedVerification?: {
    overallStatus: "pass" | "fail" | "partial" | "not_run";
    verificationDecision: "verified" | "failed" | "incomplete" | "not_run";
    policyDecision: {
      workflow: "bugfix" | "refactor" | "feature" | "investigation" | "test_fix" | "review";
      terminal: "required" | "optional" | "skipped";
      browser: "required" | "optional" | "skipped";
      applyMode: "preview_only" | "approval_gated";
      autonomyLevel: "conservative" | "balanced";
      reasons: string[];
    };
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
  } | null;
  classification?: {
    workflow: "bugfix" | "refactor" | "feature" | "investigation" | "test_fix" | "review";
    confidence: number;
    rationale: string;
  };
  promptShape?: {
    rewrittenTask: string;
    constraints: string[];
    likelyTargets: string[];
    suggestedTools: string[];
  };
  targetedRefinement?: {
    reasonKind: "weak_patch_preview" | "parsing_instability" | "terminal_verification_failed" | "browser_verification_failed" | "approval_denial" | "preview_only_stop" | "partial_verification" | "none";
    refinementInputSummary: string;
    selectedEvidence: Array<{
      kind: "terminal_command" | "terminal_output" | "browser_verification" | "verification_signal" | "implicated_file" | "context_pruning" | "patch_preview" | "history_signal" | "tool_governor" | "repo_hint" | "language_hint";
      source: "verification" | "trace" | "history" | "tool_governor" | "repo" | "language" | "patch";
      summary: string;
      traceIds: string[];
      filePaths: string[];
    }>;
    implicatedFiles: string[];
    localizedTargets: Array<{
      filePath: string;
      snippet: string;
      startLine: number | null;
      endLine: number | null;
      approximate: boolean;
      confidence: number;
      summary: string;
      evidenceKinds: Array<"terminal_command" | "terminal_output" | "browser_verification" | "verification_signal" | "implicated_file" | "context_pruning" | "patch_preview" | "history_signal" | "tool_governor" | "repo_hint" | "language_hint">;
    }>;
    selectedSnippets: Array<{
      filePath: string;
      snippet: string;
      startLine: number | null;
      endLine: number | null;
      approximate: boolean;
    }>;
    selectedRanges: Array<{
      filePath: string;
      startLine: number | null;
      endLine: number | null;
      approximate: boolean;
      reason: string;
    }>;
    evidenceToSnippetLinks: Array<{
      evidenceKind: "terminal_command" | "terminal_output" | "browser_verification" | "verification_signal" | "implicated_file" | "context_pruning" | "patch_preview" | "history_signal" | "tool_governor" | "repo_hint" | "language_hint";
      filePath: string;
      startLine: number | null;
      endLine: number | null;
      summary: string;
    }>;
    selectedVerificationSignals: string[];
    localizationSummary: string;
    refinementContextSummary: string;
    traceIds: string[];
  } | null;
  controlModel?: {
    selectedWorkflow: "bugfix" | "refactor" | "feature" | "investigation" | "test_fix" | "review";
    classification: NonNullable<PlanResponse["classification"]>;
    promptShape: NonNullable<PlanResponse["promptShape"]>;
    contextPruning: {
      maxFiles: number;
      maxSummaries: number;
      selectedFiles: string[];
      selectedSummaries: string[];
      droppedItems: string[];
      preferredSources: string[];
      rationale: string;
      summary: string;
    } | null;
    autonomyHints: {
      previewPreference: "preview_first" | "approval_gated";
      preferRepoIntelligence: boolean;
      preferGrep: boolean;
      preferVerificationMode: "minimal" | "terminal_first" | "browser_first" | "combined";
      retryBias: "tighten_context" | "refine_patch" | "stop";
      stopAfterPreview: boolean;
      rationale: string[];
      summary: string;
    };
    retryStrategy: {
      reasonKind: "parsing_issue" | "insufficient_context" | "weak_patch_proposal" | "failed_verification" | "partial_verification" | "approval_denial" | "preview_only_stop" | "verification_not_configured" | "completed";
      strategy: "tighten_context" | "refine_patch" | "rerun_verification" | "stop";
      shouldRetry: boolean;
      nextStep: string;
      rationale: string;
      summary: string;
    } | null;
    refinementDecision: {
      reasonKind: "weak_patch_preview" | "parsing_instability" | "terminal_verification_failed" | "browser_verification_failed" | "approval_denial" | "preview_only_stop" | "partial_verification" | "none";
      strategy: "retry_with_tighter_context" | "retry_with_reduced_context" | "prefer_repo_intel" | "prefer_grep" | "remain_preview_only" | "require_stronger_verification" | "stop";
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
    } | null;
    escalationDecision: {
      decision: "keep_preview_only" | "allow_apply_after_approval" | "require_stronger_evidence" | "stop";
      reason: string;
      summary: string;
      requiresStrongerVerification: boolean;
      allowsApplyAfterApproval: boolean;
      blocked: boolean;
    } | null;
    targetedRefinement: NonNullable<PlanResponse["targetedRefinement"]>;
  };
  refinementDecision?: NonNullable<PlanResponse["controlModel"]>["refinementDecision"];
  escalationDecision?: NonNullable<PlanResponse["controlModel"]>["escalationDecision"];
  refinementInputSummary?: string | null;
  selectedEvidence?: NonNullable<PlanResponse["targetedRefinement"]>["selectedEvidence"];
  implicatedFiles?: string[];
  localizedTargets?: NonNullable<PlanResponse["targetedRefinement"]>["localizedTargets"];
  selectedSnippets?: NonNullable<PlanResponse["targetedRefinement"]>["selectedSnippets"];
  selectedRanges?: NonNullable<PlanResponse["targetedRefinement"]>["selectedRanges"];
  evidenceToSnippetLinks?: NonNullable<PlanResponse["targetedRefinement"]>["evidenceToSnippetLinks"];
  selectedVerificationSignals?: string[];
  localizationSummary?: string | null;
  refinementContextSummary?: string | null;
  refinementAttempted?: boolean;
  moreActionBlocked?: boolean;
  remediation?: {
    filesApplied: string[];
    unresolvedFiles: string[];
    summary: string;
    remediationFiles: Array<{
      filePath: string;
      conflictKind: "outside_repo" | "invalid_anchor" | "missing_anchor" | "ambiguous_anchor" | "duplicate_target" | "read_failed" | "write_failed" | "low_confidence" | null;
      refusalReason: string;
      explanation: string;
      suggestedNextStep: string;
      rePreviewAllowed: boolean;
      evidenceSummary?: string;
      followUp: {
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
        approval: {
          approvalId: string | null;
          status: "not_requested" | "pending" | "approved" | "denied" | "cancelled" | "applied";
          allowed: boolean;
          action: "write_file_remediation";
          summary: string;
          source: "patch-remediation-approval-v1";
        };
        secondApplyAllowed: boolean;
        applyOutcome: {
          filePath: string;
          status: "applied" | "skipped" | "conflict" | "blocked";
          summary: string;
          reason: string;
          confidence: number | null;
          conflictKind?: "outside_repo" | "invalid_anchor" | "missing_anchor" | "ambiguous_anchor" | "duplicate_target" | "read_failed" | "write_failed" | "low_confidence";
          traceId: string;
          source: "patch-remediation-apply-v1";
        } | null;
        verification: {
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
        } | null;
        resolved: boolean;
        rationale: string;
      };
    }>;
    rePreviewAvailable: boolean;
    rePreviewReason: string | null;
    source: "patch-remediation-v1";
  } | null;
  remediationSummary?: string | null;
  remediationFiles?: NonNullable<PlanResponse["remediation"]>["remediationFiles"];
  rePreviewAvailable?: boolean;
  rePreviewResult?: {
    targetFilePaths: string[];
    patchPreview: NonNullable<PlanResponse["patchPreview"]>;
    summary: string;
    traceId: string;
    source: "patch-repreview-v1";
  } | null;
  patchApplyResult?: {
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
  } | null;
  plan: {
    summary: string;
    assumptions: string[];
    candidateFiles: string[];
    steps: string[];
    risks: string[];
    confidence: number;
  };
  patchPreview: {
    filePath: string;
    beforeSnippet: string;
    afterSnippet: string;
    rationale: string;
    confidence: number;
    summary?: string;
    fileCount?: number;
    totalLineDelta?: number;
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
    diffMetadata?: {
      beforeLength: number;
      afterLength: number;
      beforeLines: number;
      afterLines: number;
      lineDelta: number;
    };
  } | null;
  verificationResult?: {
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
  } | null;
  browserVerificationResult?: {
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
  } | null;
  executionTrace?: {
    traceId: string;
    stepsAttempted: string[];
    repoIntelligenceQuery: string | null;
    grepUsed: boolean;
    grepQuery: string | null;
    extraFileRead: string | null;
    selectedContextSources: string[];
    toolDecisions: Array<{
      traceId: string;
      action: string;
      risk: "safe" | "moderate" | "risky" | "destructive";
      result: "auto-approved" | "requires-approval" | "denied" | "cancelled";
      reason: string;
    }>;
    controlModelDecisions: Array<{
      stage: "task_classification" | "prompt_shape" | "workflow_autonomy" | "context_pruning" | "retry_strategy" | "refinement_decision" | "targeted_refinement" | "precision_localization" | "patch_escalation" | "partial_conflict_remediation" | "repreview_generation" | "remediation_reapproval" | "remediation_second_apply" | "remediation_verification_hints" | "remediation_reverification";
      summary: string;
      rationale: string[];
      selectedWorkflow?: "bugfix" | "refactor" | "feature" | "investigation" | "test_fix" | "review";
      nextStep?: string;
    }>;
    targetedRefinement: NonNullable<PlanResponse["targetedRefinement"]>;
  } | null;
  contextTrace?: {
    contextSources: string[];
    repoIntelligenceContext: string;
    languageHintContext: string;
    grepContext: string;
    additionalFileContext: string;
    contextPruning: NonNullable<PlanResponse["controlModel"]>["contextPruning"];
    refinementDecision: NonNullable<PlanResponse["controlModel"]>["refinementDecision"];
    escalationDecision: NonNullable<PlanResponse["controlModel"]>["escalationDecision"];
    targetedRefinement: NonNullable<PlanResponse["targetedRefinement"]>;
    remediationSummary?: string | null;
    rePreviewSummary?: string | null;
    remediationVerificationHintSummary?: string | null;
    remediationVerificationSummary?: string | null;
  } | null;
  toolGovernorAudit?: Array<{
    traceId: string;
    sessionId: string;
    action: string;
    risk: "safe" | "moderate" | "risky" | "destructive";
    result: "auto-approved" | "requires-approval" | "denied" | "cancelled";
    reason: string;
    createdAt: string;
  }>;
  pendingApproval?: {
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
  } | null;
  recentHistory?: {
    timeline: SessionTimelineEvent[];
    attempts: SessionAttempt[];
  };
}

export interface SessionTimelineEvent {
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

export interface SessionAttempt {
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

export async function requestPlan(input: {
  sessionId?: string;
  repoPath: string;
  task: string;
  workflowProfile?: "bugfix" | "refactor" | "feature" | "investigation" | "test_fix" | "review";
  entryFile?: string;
  verificationCommand?: string;
  browserVerification?: {
    url: string;
    timeoutMs?: number;
    maxContentChars?: number;
  };
}): Promise<PlanResponse> {
  const response = await fetch("http://localhost:8787/tasks/plan", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(input)
  });

  if (!response.ok) {
    throw new Error("Failed to request plan");
  }

  return response.json() as Promise<PlanResponse>;
}

export interface SessionApprovalsResponse {
  sessionId: string;
  status: string;
  pendingApprovals: Array<{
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
  }>;
}

export async function listPendingApprovals(sessionId: string): Promise<SessionApprovalsResponse> {
  const response = await fetch(`http://localhost:8787/sessions/${sessionId}/approvals`);
  if (!response.ok) {
    throw new Error("Failed to list pending approvals");
  }
  return response.json() as Promise<SessionApprovalsResponse>;
}

export async function decideApproval(
  sessionId: string,
  approvalId: string,
  decision: "approve" | "deny" | "cancel"
): Promise<{ status: string }> {
  const response = await fetch(`http://localhost:8787/sessions/${sessionId}/approvals/${approvalId}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ decision })
  });
  if (!response.ok) {
    throw new Error("Failed to decide approval");
  }
  return response.json() as Promise<{ status: string }>;
}

export async function getSessionResult(sessionId: string): Promise<{
  sessionId: string;
  status: string;
  latestResult: PlanResponse | null;
  pendingApprovals: Array<{ id: string }>;
  recentHistory: {
    timeline: SessionTimelineEvent[];
    attempts: SessionAttempt[];
  };
}> {
  const response = await fetch(`http://localhost:8787/sessions/${sessionId}/result`);
  if (!response.ok) {
    throw new Error("Failed to load session result");
  }
  return response.json() as Promise<{
    sessionId: string;
    status: string;
    latestResult: PlanResponse | null;
    pendingApprovals: Array<{ id: string }>;
    recentHistory: {
      timeline: SessionTimelineEvent[];
      attempts: SessionAttempt[];
    };
  }>;
}

export async function resumeSession(
  sessionId: string,
  input?: {
    verificationCommand?: string;
    browserVerification?: {
      url: string;
      timeoutMs?: number;
      maxContentChars?: number;
    };
  }
): Promise<{
  sessionId: string;
  status: string;
  applied: boolean;
  message: string;
  workflowProfile: PlanResponse["workflowProfile"];
  unifiedVerification: PlanResponse["unifiedVerification"];
  verificationResult: PlanResponse["verificationResult"];
  browserVerificationResult: PlanResponse["browserVerificationResult"];
  pendingApprovals: Array<{ id: string }>;
  latestResult: PlanResponse | null;
  recentHistory: {
    timeline: SessionTimelineEvent[];
    attempts: SessionAttempt[];
  };
}> {
  const response = await fetch(`http://localhost:8787/sessions/${sessionId}/resume`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(input ?? {})
  });
  if (!response.ok) {
    throw new Error("Failed to resume session");
  }
  return response.json() as Promise<{
    sessionId: string;
    status: string;
    applied: boolean;
    message: string;
    workflowProfile: PlanResponse["workflowProfile"];
    unifiedVerification: PlanResponse["unifiedVerification"];
    verificationResult: PlanResponse["verificationResult"];
    browserVerificationResult: PlanResponse["browserVerificationResult"];
    pendingApprovals: Array<{ id: string }>;
    latestResult: PlanResponse | null;
    recentHistory: {
      timeline: SessionTimelineEvent[];
      attempts: SessionAttempt[];
    };
  }>;
}

export async function rePreviewUnresolved(sessionId: string): Promise<{
  sessionId: string;
  status: string;
  message: string;
  remediation: PlanResponse["remediation"];
  remediationSummary: string | null;
  remediationFiles: NonNullable<PlanResponse["remediation"]>["remediationFiles"];
  rePreviewAvailable: boolean;
  rePreviewResult: NonNullable<PlanResponse["rePreviewResult"]> | null;
  patchApplyResult: PlanResponse["patchApplyResult"];
  latestResult: PlanResponse | null;
  recentHistory: {
    timeline: SessionTimelineEvent[];
    attempts: SessionAttempt[];
  };
}> {
  const response = await fetch(`http://localhost:8787/sessions/${sessionId}/repreview`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({})
  });
  if (!response.ok) {
    throw new Error("Failed to generate focused re-preview");
  }
  return response.json() as Promise<{
    sessionId: string;
    status: string;
    message: string;
    remediation: PlanResponse["remediation"];
    remediationSummary: string | null;
    remediationFiles: NonNullable<PlanResponse["remediation"]>["remediationFiles"];
    rePreviewAvailable: boolean;
    rePreviewResult: NonNullable<PlanResponse["rePreviewResult"]> | null;
    patchApplyResult: PlanResponse["patchApplyResult"];
    latestResult: PlanResponse | null;
    recentHistory: {
      timeline: SessionTimelineEvent[];
      attempts: SessionAttempt[];
    };
  }>;
}

export async function requestRemediationReapproval(sessionId: string, filePath: string): Promise<{
  sessionId: string;
  status: string;
  message: string;
  approval: NonNullable<PlanResponse["pendingApproval"]>;
  remediation: PlanResponse["remediation"];
  remediationSummary: string | null;
  remediationFiles: NonNullable<PlanResponse["remediation"]>["remediationFiles"];
  rePreviewResult: NonNullable<PlanResponse["rePreviewResult"]> | null;
  latestResult: PlanResponse | null;
  pendingApprovals: Array<{ id: string }>;
  recentHistory: {
    timeline: SessionTimelineEvent[];
    attempts: SessionAttempt[];
  };
}> {
  const response = await fetch(`http://localhost:8787/sessions/${sessionId}/remediation/reapproval`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ filePath })
  });
  if (!response.ok) {
    throw new Error("Failed to request remediation approval");
  }
  return response.json() as Promise<{
    sessionId: string;
    status: string;
    message: string;
    approval: NonNullable<PlanResponse["pendingApproval"]>;
    remediation: PlanResponse["remediation"];
    remediationSummary: string | null;
    remediationFiles: NonNullable<PlanResponse["remediation"]>["remediationFiles"];
    rePreviewResult: NonNullable<PlanResponse["rePreviewResult"]> | null;
    latestResult: PlanResponse | null;
    pendingApprovals: Array<{ id: string }>;
    recentHistory: {
      timeline: SessionTimelineEvent[];
      attempts: SessionAttempt[];
    };
  }>;
}

export async function applyRemediationPreview(sessionId: string, filePath: string): Promise<{
  sessionId: string;
  status: string;
  message: string;
  applyOutcome: NonNullable<NonNullable<PlanResponse["remediation"]>["remediationFiles"][number]["followUp"]["applyOutcome"]>;
  remediationVerification: NonNullable<NonNullable<PlanResponse["remediation"]>["remediationFiles"][number]["followUp"]["verification"]> | null;
  selectedVerificationHints: NonNullable<NonNullable<PlanResponse["remediation"]>["remediationFiles"][number]["followUp"]["verification"]>["selectedVerificationHints"] | null;
  verificationHintSummary: string | null;
  verificationSelectionReason: string | null;
  remediation: PlanResponse["remediation"];
  remediationSummary: string | null;
  remediationFiles: NonNullable<PlanResponse["remediation"]>["remediationFiles"];
  rePreviewResult: NonNullable<PlanResponse["rePreviewResult"]> | null;
  latestResult: PlanResponse | null;
  pendingApprovals: Array<{ id: string }>;
  recentHistory: {
    timeline: SessionTimelineEvent[];
    attempts: SessionAttempt[];
  };
}> {
  const response = await fetch(`http://localhost:8787/sessions/${sessionId}/remediation/apply`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ filePath })
  });
  if (!response.ok) {
    throw new Error("Failed to apply remediation file");
  }
  return response.json() as Promise<{
    sessionId: string;
    status: string;
    message: string;
    applyOutcome: NonNullable<NonNullable<PlanResponse["remediation"]>["remediationFiles"][number]["followUp"]["applyOutcome"]>;
    remediationVerification: NonNullable<NonNullable<PlanResponse["remediation"]>["remediationFiles"][number]["followUp"]["verification"]> | null;
    selectedVerificationHints: NonNullable<NonNullable<PlanResponse["remediation"]>["remediationFiles"][number]["followUp"]["verification"]>["selectedVerificationHints"] | null;
    verificationHintSummary: string | null;
    verificationSelectionReason: string | null;
    remediation: PlanResponse["remediation"];
    remediationSummary: string | null;
    remediationFiles: NonNullable<PlanResponse["remediation"]>["remediationFiles"];
    rePreviewResult: NonNullable<PlanResponse["rePreviewResult"]> | null;
    latestResult: PlanResponse | null;
    pendingApprovals: Array<{ id: string }>;
    recentHistory: {
      timeline: SessionTimelineEvent[];
      attempts: SessionAttempt[];
    };
  }>;
}

export async function getSessionTimeline(sessionId: string): Promise<{
  sessionId: string;
  status: string;
  timeline: SessionTimelineEvent[];
}> {
  const response = await fetch(`http://localhost:8787/sessions/${sessionId}/timeline`);
  if (!response.ok) {
    throw new Error("Failed to load session timeline");
  }
  return response.json() as Promise<{
    sessionId: string;
    status: string;
    timeline: SessionTimelineEvent[];
  }>;
}

export async function getSessionAttempts(sessionId: string): Promise<{
  sessionId: string;
  status: string;
  attempts: SessionAttempt[];
}> {
  const response = await fetch(`http://localhost:8787/sessions/${sessionId}/attempts`);
  if (!response.ok) {
    throw new Error("Failed to load session attempts");
  }
  return response.json() as Promise<{
    sessionId: string;
    status: string;
    attempts: SessionAttempt[];
  }>;
}
