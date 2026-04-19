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
  type: SessionTimelineEvent["type"];
  title: string;
  summary: string;
  category: "session" | "approval" | "verification" | "apply" | "remediation" | "refinement";
  timestamp: string;
  status: string;
  attemptLabel: string;
  attemptNumber: number | null;
  files: string[];
  traceIds: string[];
  payload: Record<string, string | number | boolean | null>;
  jumpTarget: EventJumpTarget | null;
}

export interface EventJumpTarget {
  kind: "verification" | "remediation" | "execution_trace" | "context_trace" | "audit";
  sectionId:
    | "verification-summary"
    | "focused-remediation-verification"
    | "apply-remediation"
    | "raw-execution-trace"
    | "raw-context-trace"
    | "raw-tool-governor-audit";
  label: string;
  summary: string;
}

export type HistoryFilterCategory = "all" | TimelineStoryItem["category"];

export interface HistoryFilterState {
  category: HistoryFilterCategory;
  attemptNumber: number | "all";
  file: string | "all";
  status: string | "all";
}

export interface HistoryFilterOption<T extends string | number> {
  value: T;
  label: string;
  count: number;
}

export interface HistoryFilterOptions {
  categories: Array<HistoryFilterOption<HistoryFilterCategory>>;
  attempts: Array<HistoryFilterOption<number>>;
  files: Array<HistoryFilterOption<string>>;
  statuses: Array<HistoryFilterOption<string>>;
}

export interface FilteredHistoryView {
  timeline: TimelineStoryItem[];
  attempts: SessionAttempt[];
  summary: string;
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

function eventStatus(event: SessionTimelineEvent): string {
  const payloadStatus = typeof event.payload?.status === "string" ? event.payload.status : null;
  if (payloadStatus) {
    return payloadStatus;
  }

  switch (event.type) {
    case "approval_requested":
      return "pending";
    case "approval_decided":
      if (event.summary.includes(" denied")) {
        return "denied";
      }
      if (event.summary.includes(" cancelled")) {
        return "cancelled";
      }
      if (event.summary.includes(" approved")) {
        return "approved";
      }
      return "decided";
    case "patch_applied":
      if (event.summary.includes("skipped") || event.summary.includes("partial")) {
        return "partial";
      }
      return "applied";
    case "terminal_verification_run":
    case "browser_verification_run":
    case "verification_result_aggregated":
      if (event.summary.includes(" fail")) {
        return "fail";
      }
      if (event.summary.includes("partial")) {
        return "partial";
      }
      if (event.summary.includes("pass")) {
        return "pass";
      }
      if (event.summary.includes("No ")) {
        return "not_run";
      }
      return "verification";
    case "remediation_suggested":
      return "needs_attention";
    case "repreview_generated":
      return "preview_ready";
    case "remediation_apply_started":
      return "apply_started";
    case "remediation_verification_hint_selected":
      return "hint_selected";
    case "refinement_input_selected":
    case "refinement_attempted":
      return "refinement";
    case "runtime_error":
      return "error";
    default:
      return "recorded";
  }
}

function eventJumpTarget(event: SessionTimelineEvent): EventJumpTarget | null {
  switch (event.type) {
    case "terminal_verification_run":
    case "browser_verification_run":
    case "verification_result_aggregated":
      return {
        kind: "verification",
        sectionId: "verification-summary",
        label: "Verification",
        summary: "Jump to the verification summary and evidence."
      };
    case "remediation_verification_hint_selected":
      return {
        kind: "verification",
        sectionId: "focused-remediation-verification",
        label: "Focused verification",
        summary: "Jump to the file-scoped remediation verification block."
      };
    case "remediation_suggested":
    case "repreview_generated":
    case "remediation_apply_started":
      return {
        kind: "remediation",
        sectionId: "apply-remediation",
        label: "Remediation",
        summary: "Jump to the remediation summary and follow-up state."
      };
    case "approval_requested":
    case "approval_decided":
      return {
        kind: "audit",
        sectionId: "raw-tool-governor-audit",
        label: "Approval audit",
        summary: "Jump to the recorded approval and governor audit detail."
      };
    case "patch_applied":
    case "session_resumed":
    case "task_planned":
    case "session_created":
      return {
        kind: "execution_trace",
        sectionId: "raw-execution-trace",
        label: "Execution trace",
        summary: "Jump to the execution trace for the related run."
      };
    case "refinement_input_selected":
    case "refinement_attempted":
    case "patch_escalation_decided":
      return {
        kind: "context_trace",
        sectionId: "raw-context-trace",
        label: "Context trace",
        summary: "Jump to the context and refinement trace detail."
      };
    case "runtime_error":
      return {
        kind: "execution_trace",
        sectionId: "raw-execution-trace",
        label: "Runtime detail",
        summary: "Jump to the execution trace for the related error path."
      };
    default:
      return null;
  }
}

function inferAttemptNumber(event: SessionTimelineEvent, attempts: SessionAttempt[]): number | null {
  if (typeof event.attemptNumber === "number") {
    return event.attemptNumber;
  }

  const payloadAttempt = event.payload?.attemptNumber;
  if (typeof payloadAttempt === "number") {
    return payloadAttempt;
  }

  const summaryMatch = event.summary.match(/\battempt\s+(\d+)\b/i);
  if (summaryMatch) {
    return Number(summaryMatch[1]);
  }

  const eventTime = Date.parse(event.timestamp);
  if (Number.isNaN(eventTime) || attempts.length === 0) {
    return null;
  }

  const sortedAttempts = attempts
    .slice()
    .sort((left, right) => Date.parse(left.startedAt) - Date.parse(right.startedAt));

  for (let index = 0; index < sortedAttempts.length; index += 1) {
    const attempt = sortedAttempts[index]!;
    const nextAttempt = sortedAttempts[index + 1] ?? null;
    const startTime = Date.parse(attempt.startedAt);
    const nextStartTime = nextAttempt ? Date.parse(nextAttempt.startedAt) : Number.POSITIVE_INFINITY;
    if (!Number.isNaN(startTime) && eventTime >= startTime && eventTime < nextStartTime) {
      return attempt.attemptNumber;
    }
  }

  return null;
}

export function buildTimelineStory(timeline: SessionTimelineEvent[], attempts: SessionAttempt[] = []): TimelineStoryItem[] {
  return timeline.map((event) => {
    const payload = event.payload ?? {};
    const files = uniqueStrings([
      typeof payload.filePath === "string" ? compactPath(payload.filePath) : "",
      typeof payload.files === "string"
        ? payload.files.split(",").map((item) => compactPath(item.trim())).join(", ")
        : "",
      typeof payload.targetFile === "string" ? compactPath(payload.targetFile) : ""
    ].flatMap((value) => value.split(", ").filter(Boolean)));
    const attemptNumber = inferAttemptNumber(event, attempts);

    return {
      id: event.id,
      type: event.type,
      title: event.type.replaceAll("_", " "),
      summary: event.summary,
      category: eventCategory(event.type),
      timestamp: event.timestamp,
      status: eventStatus(event),
      attemptLabel: attemptNumber ? `Attempt ${attemptNumber}` : "Session",
      attemptNumber,
      files,
      traceIds: event.traceIds,
      payload,
      jumpTarget: eventJumpTarget(event)
    };
  });
}

export function buildHistoryFilterOptions(
  timeline: TimelineStoryItem[],
  attempts: SessionAttempt[]
): HistoryFilterOptions {
  const categoryValues: HistoryFilterCategory[] = ["approval", "verification", "apply", "remediation", "refinement", "session"];
  const categories = categoryValues
    .map((value) => ({
      value,
      label: value,
      count: timeline.filter((event) => event.category === value).length
    }))
    .filter((option) => option.count > 0);

  const attemptNumbers = Array.from(new Set(attempts.map((attempt) => attempt.attemptNumber))).sort((a, b) => a - b);
  const attemptOptions = attemptNumbers.map((value) => ({
    value,
    label: `Attempt ${value}`,
    count: timeline.filter((event) => event.attemptNumber === value).length || attempts.filter((attempt) => attempt.attemptNumber === value).length
  }));

  const files = Array.from(new Set(timeline.flatMap((event) => event.files))).sort();
  const fileOptions = files.map((value) => ({
    value,
    label: value,
    count: timeline.filter((event) => event.files.includes(value)).length
  }));

  const statuses = Array.from(new Set([
    ...timeline.map((event) => event.status),
    ...attempts.map((attempt) => attempt.status)
  ])).sort();
  const statusOptions = statuses.map((value) => ({
    value,
    label: value.replaceAll("_", " "),
    count: timeline.filter((event) => event.status === value).length + attempts.filter((attempt) => attempt.status === value).length
  }));

  return {
    categories,
    attempts: attemptOptions,
    files: fileOptions,
    statuses: statusOptions
  };
}

export function createDefaultHistoryFilter(): HistoryFilterState {
  return {
    category: "all",
    attemptNumber: "all",
    file: "all",
    status: "all"
  };
}

function matchesAttemptFilter(
  attempt: SessionAttempt,
  filter: HistoryFilterState,
  matchingEvents: TimelineStoryItem[]
): boolean {
  if (filter.attemptNumber !== "all" && attempt.attemptNumber !== filter.attemptNumber) {
    return false;
  }
  if (filter.status !== "all" && attempt.status !== filter.status) {
    return false;
  }
  if (filter.file !== "all" || filter.category !== "all") {
    return matchingEvents.some((event) => event.attemptNumber === attempt.attemptNumber);
  }
  return true;
}

export function filterHistory(
  timeline: TimelineStoryItem[],
  attempts: SessionAttempt[],
  filter: HistoryFilterState
): FilteredHistoryView {
  const filteredTimeline = timeline.filter((event) => {
    if (filter.category !== "all" && event.category !== filter.category) {
      return false;
    }
    if (filter.attemptNumber !== "all" && event.attemptNumber !== filter.attemptNumber) {
      return false;
    }
    if (filter.file !== "all" && !event.files.includes(filter.file)) {
      return false;
    }
    if (filter.status !== "all" && event.status !== filter.status) {
      return false;
    }
    return true;
  });

  const filteredAttempts = attempts.filter((attempt) => matchesAttemptFilter(attempt, filter, filteredTimeline));
  const summaryParts = [
    `${filteredTimeline.length} of ${timeline.length} events`,
    `${filteredAttempts.length} of ${attempts.length} attempts`
  ];
  if (filter.category !== "all") {
    summaryParts.push(`category ${filter.category}`);
  }
  if (filter.attemptNumber !== "all") {
    summaryParts.push(`attempt ${filter.attemptNumber}`);
  }
  if (filter.file !== "all") {
    summaryParts.push(`file ${filter.file}`);
  }
  if (filter.status !== "all") {
    summaryParts.push(`status ${filter.status.replaceAll("_", " ")}`);
  }

  return {
    timeline: filteredTimeline,
    attempts: filteredAttempts,
    summary: summaryParts.join(" · ")
  };
}

export function historyFilterHasValue(filter: HistoryFilterState): boolean {
  return filter.category !== "all" || filter.attemptNumber !== "all" || filter.file !== "all" || filter.status !== "all";
}

export function countHistoryHighlights(timeline: TimelineStoryItem[]): { categoryCount: number; fileCount: number; attemptCount: number } {
  return {
    categoryCount: Array.from(new Set(timeline.map((event) => event.category))).length,
    fileCount: Array.from(new Set(timeline.flatMap((event) => event.files))).length,
    attemptCount: Array.from(new Set(timeline.map((event) => event.attemptNumber).filter((value): value is number => value !== null))).length
  };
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
