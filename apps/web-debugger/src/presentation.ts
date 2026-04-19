import type { PlanResponse, SessionAttempt, SessionTimelineEvent } from "./api/client";

export type DebuggerTone = "neutral" | "info" | "success" | "warning" | "danger";

export interface SummaryCardData {
  label: string;
  value: string;
  detail: string;
  tone: DebuggerTone;
}

export interface VerificationSummaryData {
  status: string;
  selectedMode: string;
  summary: string;
  rationale: string;
  evidence: string;
  tone: DebuggerTone;
}

export interface ApplySummaryData {
  status: string;
  summary: string;
  nextAction: string;
  appliedCount: number;
  unresolvedCount: number;
  resolvedCount: number;
  tone: DebuggerTone;
}

export interface HistorySummaryData {
  attemptCount: number;
  timelineCount: number;
  approvalCount: number;
  remediationCount: number;
  verificationCount: number;
  latestEvent: string;
  latestAttempt: string;
}

export interface TimelineStoryItem {
  id: string;
  title: string;
  summary: string;
  category: "session" | "approval" | "verification" | "apply" | "remediation" | "refinement";
  timestamp: string;
  attemptLabel: string;
  files: string[];
  traceIds: string[];
  payload: Record<string, string | number | boolean | null>;
}

export function compactPath(filePath: string): string {
  if (!filePath) {
    return "none";
  }
  const normalized = filePath.replace(/\\/g, "/");
  const segments = normalized.split("/");
  if (segments.length <= 3) {
    return normalized;
  }
  return segments.slice(-3).join("/");
}

export function toneForStatus(status: string): DebuggerTone {
  if (status === "pass" || status === "applied" || status === "resolved" || status === "success") {
    return "success";
  }
  if (status === "fail" || status === "blocked" || status === "denied") {
    return "danger";
  }
  if (status === "partial" || status === "awaiting_approval" || status === "ready_to_resume") {
    return "warning";
  }
  if (status === "not_run" || status === "preview_only" || status === "not_available") {
    return "info";
  }
  return "neutral";
}

function latestRemediationVerification(result: PlanResponse | null) {
  return result?.remediation?.remediationFiles
    .map((item) => item.followUp.verification)
    .find((item) => item);
}

function latestRemediationFile(result: PlanResponse | null) {
  return result?.remediation?.remediationFiles.find((item) => !item.followUp.resolved)
    ?? result?.remediation?.remediationFiles[0]
    ?? null;
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.filter((value) => value.length > 0)));
}

function eventCategory(type: SessionTimelineEvent["type"]): TimelineStoryItem["category"] {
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

export function buildTimelineStory(timeline: SessionTimelineEvent[]): TimelineStoryItem[] {
  return timeline.map((event) => {
    const payload = event.payload ?? {};
    const files = uniqueStrings([
      typeof payload.filePath === "string" ? compactPath(payload.filePath) : "",
      typeof payload.files === "string"
        ? payload.files.split(",").map((item) => compactPath(item.trim())).join(", ")
        : "",
      typeof payload.targetFile === "string" ? compactPath(payload.targetFile) : ""
    ].flatMap((value) => value.split(", ").filter(Boolean)));

    return {
      id: event.id,
      title: event.type.replaceAll("_", " "),
      summary: event.summary,
      category: eventCategory(event.type),
      timestamp: event.timestamp,
      attemptLabel: event.attemptNumber ? `Attempt ${event.attemptNumber}` : "Session",
      files,
      traceIds: event.traceIds,
      payload
    };
  });
}

export function buildHistorySummary(attempts: SessionAttempt[], timeline: SessionTimelineEvent[]): HistorySummaryData {
  return {
    attemptCount: attempts.length,
    timelineCount: timeline.length,
    approvalCount: timeline.filter((event) => event.type.startsWith("approval_")).length,
    remediationCount: timeline.filter((event) => event.type.includes("remediation") || event.type.includes("repreview")).length,
    verificationCount: timeline.filter((event) => event.type.includes("verification")).length,
    latestEvent: timeline.at(-1)?.summary ?? "No events recorded yet.",
    latestAttempt: attempts.at(-1)?.outcome ?? "No attempts recorded yet."
  };
}

export function buildVerificationSummary(result: PlanResponse | null): VerificationSummaryData {
  const remediationVerification = latestRemediationVerification(result);
  const selectedMode = remediationVerification?.selectedMode
    ?? ((result?.unifiedVerification?.terminal?.ran && result?.unifiedVerification?.browser?.ran)
      ? "mixed"
      : result?.unifiedVerification?.terminal?.ran
        ? "terminal"
        : result?.unifiedVerification?.browser?.ran
          ? "browser"
          : "unknown");
  const status = remediationVerification?.status ?? result?.unifiedVerification?.overallStatus ?? "not_run";
  const rationale = remediationVerification?.selectionReason
    ?? result?.verificationPolicy?.reasons?.[0]
    ?? "No verification rationale recorded.";
  const evidence = remediationVerification?.evidenceSummary
    ?? result?.selectedVerificationSignals?.join(" | ")
    ?? result?.unifiedVerification?.reasons?.[0]
    ?? "No verification evidence recorded.";

  return {
    status,
    selectedMode,
    summary: remediationVerification?.summary ?? result?.unifiedVerification?.summary ?? "Verification has not run yet.",
    rationale,
    evidence,
    tone: toneForStatus(status)
  };
}

export function buildApplySummary(result: PlanResponse | null, pendingApprovals: Array<{ id: string }>): ApplySummaryData {
  const remediation = result?.remediation ?? null;
  const patchApplyResult = result?.patchApplyResult ?? null;
  const unresolvedCount = remediation?.unresolvedFiles.length ?? 0;
  const resolvedCount = remediation?.remediationFiles.filter((item) => item.followUp.resolved).length ?? 0;
  const appliedCount = patchApplyResult?.filesApplied.length ?? remediation?.filesApplied.length ?? 0;
  const status = unresolvedCount > 0
    ? (appliedCount > 0 ? "partial" : "blocked")
    : patchApplyResult
      ? "applied"
      : "not_started";
  const nextAction = pendingApprovals.length > 0
    ? "Respond to the pending approval gate."
    : remediation?.rePreviewAvailable
      ? "Generate a focused re-preview for unresolved files."
      : latestRemediationFile(result)?.followUp.approval.status === "not_requested"
        ? "Request file-scoped approval for the unresolved file."
        : latestRemediationFile(result)?.followUp.secondApplyAllowed
          ? "Apply the focused remediation patch."
          : result?.moreActionBlocked
            ? "More action is currently blocked."
            : "No immediate remediation action is required.";

  return {
    status,
    summary: remediation?.summary ?? patchApplyResult?.summary ?? "Apply has not started yet.",
    nextAction,
    appliedCount,
    unresolvedCount,
    resolvedCount,
    tone: toneForStatus(status)
  };
}

export function buildSummaryCards(
  result: PlanResponse | null,
  pendingApprovals: Array<{ id: string }>,
  attempts: SessionAttempt[],
  timeline: SessionTimelineEvent[]
): SummaryCardData[] {
  const verification = buildVerificationSummary(result);
  const apply = buildApplySummary(result, pendingApprovals);
  const history = buildHistorySummary(attempts, timeline);

  return [
    {
      label: "Workflow",
      value: result?.workflowProfile?.name ?? "unknown",
      detail: result?.controlModel?.autonomyHints?.summary ?? "No workflow summary recorded.",
      tone: "info"
    },
    {
      label: "Verification",
      value: `${verification.status} · ${verification.selectedMode}`,
      detail: verification.summary,
      tone: verification.tone
    },
    {
      label: "Apply",
      value: `${apply.status} · ${apply.appliedCount} applied`,
      detail: apply.summary,
      tone: apply.tone
    },
    {
      label: "Remediation",
      value: result?.remediation ? `${apply.unresolvedCount} open / ${apply.resolvedCount} resolved` : "none",
      detail: result?.remediation?.summary ?? "No remediation needed.",
      tone: apply.unresolvedCount > 0 ? "warning" : "success"
    },
    {
      label: "Approvals",
      value: pendingApprovals.length === 0 ? "clear" : `${pendingApprovals.length} waiting`,
      detail: pendingApprovals.length === 0 ? "No pending approvals." : "Approval input is required before the next risky action.",
      tone: pendingApprovals.length === 0 ? "success" : "warning"
    },
    {
      label: "History",
      value: `${history.attemptCount} attempts · ${history.timelineCount} events`,
      detail: history.latestEvent,
      tone: "neutral"
    }
  ];
}
