import type {
  PatchRemediationSummaryShape,
  SessionRecentHistoryShape,
  SessionTimelineEventShape,
  UnifiedVerificationShape,
  WorkflowProfileShape,
  ZedResultPresentationShape
} from "./types.js";

function countResolvedRemediation(remediation: PatchRemediationSummaryShape | null | undefined): number {
  return remediation?.remediationFiles.filter((item) => item.followUp.resolved).length ?? 0;
}

function selectVerificationMode(remediation: PatchRemediationSummaryShape | null | undefined, unifiedVerification: UnifiedVerificationShape): ZedResultPresentationShape["verification"]["selectedMode"] {
  const remediationMode = remediation?.remediationFiles.find((item) => item.followUp.verification)?.followUp.verification?.selectedMode;
  if (remediationMode) {
    return remediationMode;
  }

  const terminalRan = unifiedVerification.terminal?.ran ?? false;
  const browserRan = unifiedVerification.browser?.ran ?? false;
  if (terminalRan && browserRan) {
    return "mixed";
  }
  if (terminalRan) {
    return "terminal";
  }
  if (browserRan) {
    return "browser";
  }
  return unifiedVerification.overallStatus === "not_run" ? "unknown" : "not_available";
}

function summarizeApprovalLabel(pendingApprovalCount: number): string {
  if (pendingApprovalCount === 0) {
    return "No pending approvals";
  }
  return pendingApprovalCount === 1 ? "1 approval waiting" : `${pendingApprovalCount} approvals waiting`;
}

function summarizeRemediationLabel(remediation: PatchRemediationSummaryShape | null | undefined): string {
  const unresolvedCount = remediation?.unresolvedFiles.length ?? 0;
  if (unresolvedCount === 0) {
    return remediation ? "No unresolved files" : "No remediation needed";
  }
  return unresolvedCount === 1 ? "1 file still needs attention" : `${unresolvedCount} files still need attention`;
}

function summarizeHeadline(input: {
  message?: string | null;
  patchApplySummary?: string | null;
  remediationSummary?: string | null;
  verificationSummary?: string | null;
  workflowName?: string | null;
}): string {
  return input.message
    ?? input.remediationSummary
    ?? input.patchApplySummary
    ?? input.verificationSummary
    ?? (input.workflowName ? `${input.workflowName} session ready.` : "Session ready.");
}

function summarizeApplyStatus(remediation: PatchRemediationSummaryShape | null | undefined, patchApplySummary: string | null | undefined, appliedCount: number, skippedCount: number): ZedResultPresentationShape["apply"]["status"] {
  if (!patchApplySummary && !remediation) {
    return "not_started";
  }
  if ((remediation?.unresolvedFiles.length ?? 0) > 0) {
    return appliedCount > 0 ? "partial" : "blocked";
  }
  return "applied";
}

function summarizeNextAction(input: {
  pendingApprovalCount: number;
  remediation: PatchRemediationSummaryShape | null | undefined;
  unifiedVerification: UnifiedVerificationShape;
  blocked: boolean;
}): string {
  if (input.pendingApprovalCount > 0) {
    return "Respond to the pending approval gate.";
  }
  if (input.remediation?.rePreviewAvailable) {
    return "Generate a focused re-preview for unresolved files.";
  }
  const unresolvedFile = input.remediation?.remediationFiles.find((item) => !item.followUp.resolved);
  if (unresolvedFile?.followUp.approval.status === "not_requested" && unresolvedFile.followUp.approval.allowed) {
    return "Request file-scoped approval for the unresolved file.";
  }
  if (unresolvedFile?.followUp.secondApplyAllowed) {
    return "Apply the focused remediation patch for the unresolved file.";
  }
  if (input.blocked) {
    return "More action is blocked until evidence or approvals improve.";
  }
  if (input.unifiedVerification.overallStatus === "partial") {
    return "Review the partial verification evidence before continuing.";
  }
  if (input.unifiedVerification.overallStatus === "fail") {
    return "Investigate the failing verification signal before another apply.";
  }
  return "No immediate follow-up is required.";
}

function countHistory(history: SessionRecentHistoryShape, predicate: (eventType: string) => boolean): number {
  return history.timeline.filter((event) => predicate(event.type)).length;
}

function compactPath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const parts = normalized.split("/");
  return parts.length <= 3 ? normalized : parts.slice(-3).join("/");
}

function historyCategory(type: SessionTimelineEventShape["type"]): "approval" | "verification" | "apply" | "remediation" | "refinement" | "session" {
  if (type.startsWith("approval_")) {
    return "approval";
  }
  if (type.includes("verification")) {
    return "verification";
  }
  if (type.includes("remediation") || type.includes("repreview")) {
    return "remediation";
  }
  if (type.includes("patch") || type === "session_resumed") {
    return "apply";
  }
  if (type.includes("refinement") || type.includes("escalation")) {
    return "refinement";
  }
  return "session";
}

function extractNotableFiles(history: SessionRecentHistoryShape): string[] {
  const values = history.timeline.flatMap((event) => {
    const payload = event.payload ?? {};
    return [
      typeof payload.filePath === "string" ? compactPath(payload.filePath) : null,
      typeof payload.targetFile === "string" ? compactPath(payload.targetFile) : null
    ].filter((value): value is string => value !== null);
  });
  return Array.from(new Set(values)).slice(0, 5);
}

function buildJumpTargets(input: {
  hasRemediation: boolean;
  hasExecutionTrace: boolean;
  hasContextTrace: boolean;
  hasAudit: boolean;
  verificationMode: ZedResultPresentationShape["verification"]["selectedMode"];
}): ZedResultPresentationShape["history"]["drilldown"]["jumpTargets"] {
  const targets: ZedResultPresentationShape["history"]["drilldown"]["jumpTargets"] = [];
  if (input.verificationMode !== "unknown") {
    targets.push({ key: "verification", label: "Verification detail" });
  }
  if (input.hasRemediation) {
    targets.push({ key: "remediation", label: "Remediation detail" });
  }
  if (input.hasExecutionTrace) {
    targets.push({ key: "execution_trace", label: "Execution trace" });
  }
  if (input.hasContextTrace) {
    targets.push({ key: "context_trace", label: "Context trace" });
  }
  if (input.hasAudit) {
    targets.push({ key: "audit", label: "Governor audit" });
  }
  return targets;
}

function buildHistoryDrilldown(
  history: SessionRecentHistoryShape
): Omit<ZedResultPresentationShape["history"]["drilldown"], "jumpTargets"> {
  const categories: Array<"approval" | "verification" | "apply" | "remediation" | "refinement" | "session"> = ["approval", "verification", "apply", "remediation", "refinement", "session"];
  const categoryCounts = categories
    .map((key) => ({
      key,
      count: history.timeline.filter((event) => historyCategory(event.type) === key).length
    }))
    .filter((item) => item.count > 0);
  const recommendedCategory = categoryCounts.length === 0
    ? "all"
    : categoryCounts[0]!.key === "session" && categoryCounts.length > 1
      ? categoryCounts[1]!.key
      : categoryCounts[0]!.key;

  return {
    categories: categoryCounts,
    attemptNumbers: Array.from(new Set(history.attempts.map((attempt) => attempt.attemptNumber))).sort((a, b) => a - b),
    notableFiles: extractNotableFiles(history),
    recommendedCategory
  };
}

export function buildZedResultPresentation(input: {
  workflowProfile: WorkflowProfileShape | null;
  unifiedVerification: UnifiedVerificationShape;
  patchApplySummary?: string | null;
  patchApplyResult?: { filesApplied: string[]; filesSkipped: string[] } | null;
  remediation?: PatchRemediationSummaryShape | null;
  pendingApprovalCount: number;
  recentHistory: SessionRecentHistoryShape;
  message?: string | null;
  blocked?: boolean;
  hasExecutionTrace?: boolean;
  hasContextTrace?: boolean;
  hasAudit?: boolean;
}): ZedResultPresentationShape {
  const appliedCount = input.patchApplyResult?.filesApplied.length ?? 0;
  const skippedCount = input.patchApplyResult?.filesSkipped.length ?? 0;
  const unresolvedCount = input.remediation?.unresolvedFiles.length ?? 0;
  const resolvedRemediationCount = countResolvedRemediation(input.remediation);
  const blocked = input.blocked ?? false;
  const verificationMode = selectVerificationMode(input.remediation, input.unifiedVerification);
  const verificationRationale = input.remediation?.remediationFiles
    .find((item) => item.followUp.verification?.selectionReason)
    ?.followUp.verification?.selectionReason
    ?? input.unifiedVerification.reasons[0]
    ?? "No verification rationale recorded.";
  const applySummary = input.remediation?.summary
    ?? input.patchApplySummary
    ?? "Apply has not started yet.";
  const history = input.recentHistory;

  return {
    overview: {
      headline: summarizeHeadline({
        message: input.message,
        remediationSummary: input.remediation?.summary ?? null,
        patchApplySummary: input.patchApplySummary ?? null,
        verificationSummary: input.unifiedVerification.summary,
        workflowName: input.workflowProfile?.name ?? null
      }),
      statusTone: input.unifiedVerification.overallStatus === "fail"
        ? "danger"
        : unresolvedCount > 0 || input.pendingApprovalCount > 0 || input.unifiedVerification.overallStatus === "partial"
          ? "warning"
          : appliedCount > 0 || input.unifiedVerification.overallStatus === "pass"
            ? "success"
            : "info",
      workflowLabel: input.workflowProfile
        ? `${input.workflowProfile.name} · ${input.workflowProfile.applyMode.replace("_", " ")}`
        : "Workflow unavailable",
      verificationLabel: `${input.unifiedVerification.overallStatus} · ${verificationMode}`,
      approvalLabel: summarizeApprovalLabel(input.pendingApprovalCount),
      remediationLabel: summarizeRemediationLabel(input.remediation)
    },
    workflow: {
      profile: input.workflowProfile?.name ?? null,
      autonomyLevel: input.workflowProfile?.autonomyLevel ?? null,
      applyMode: input.workflowProfile?.applyMode ?? null,
      summary: input.workflowProfile?.reasons[0] ?? "No workflow summary recorded.",
      blocked
    },
    verification: {
      status: input.unifiedVerification.overallStatus,
      summary: input.unifiedVerification.summary,
      selectedMode: verificationMode,
      rationale: verificationRationale,
      actionable: input.unifiedVerification.overallStatus !== "pass" || unresolvedCount > 0 || input.pendingApprovalCount > 0
    },
    apply: {
      status: summarizeApplyStatus(input.remediation, input.patchApplySummary, appliedCount, skippedCount),
      summary: applySummary,
      appliedCount,
      skippedCount,
      unresolvedCount,
      resolvedRemediationCount,
      nextAction: summarizeNextAction({
        pendingApprovalCount: input.pendingApprovalCount,
        remediation: input.remediation,
        unifiedVerification: input.unifiedVerification,
        blocked
      })
    },
    history: {
      attemptCount: history.attempts.length,
      timelineEventCount: history.timeline.length,
      approvalEventCount: countHistory(history, (type) => type.startsWith("approval_")),
      remediationEventCount: countHistory(history, (type) => type.includes("remediation") || type.includes("repreview")),
      verificationEventCount: countHistory(history, (type) => type.includes("verification")),
      latestEventSummary: history.timeline.at(-1)?.summary ?? null,
      latestAttemptOutcome: history.attempts.at(-1)?.outcome ?? null,
      drilldown: {
        ...buildHistoryDrilldown(history),
        jumpTargets: buildJumpTargets({
          hasRemediation: Boolean(input.remediation),
          hasExecutionTrace: input.hasExecutionTrace ?? false,
          hasContextTrace: input.hasContextTrace ?? false,
          hasAudit: input.hasAudit ?? false,
          verificationMode
        })
      }
    }
  };
}
