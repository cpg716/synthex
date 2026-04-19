import type {
  BrowserVerificationResult,
  ContextTrace,
  ExecutionTrace,
  PatchPreview,
  RefinementReasonKind,
  TargetedRefinementEvidence,
  TargetedRefinementInputBundle,
  UnifiedVerificationResult,
  VerificationResult,
  WorkflowKind
} from "@synthex/shared";

const MAX_EVIDENCE = 6;
const MAX_FILES = 4;
const MAX_SIGNALS = 4;
const MAX_SUMMARY = 180;

interface TimelineSignal {
  type: string;
  summary: string;
  traceIds?: string[];
}

interface AttemptSignal {
  outcome: string;
  status: string;
  blockedReason?: string;
  escalationSummary?: string;
  refinementSummary?: string;
  traceIds?: string[];
}

interface ToolGovernorSignal {
  traceId: string;
  action: string;
  result: string;
  reason: string;
}

export interface BuildTargetedRefinementInput {
  workflow: WorkflowKind;
  reasonKind: RefinementReasonKind;
  unifiedVerification?: UnifiedVerificationResult | null;
  verificationResult?: VerificationResult | null;
  browserVerificationResult?: BrowserVerificationResult | null;
  executionTrace?: ExecutionTrace | null;
  contextTrace?: ContextTrace | null;
  recentTimeline?: TimelineSignal[];
  recentAttempts?: AttemptSignal[];
  toolGovernorAudit?: ToolGovernorSignal[];
  patchPreview?: PatchPreview | null;
}

function compact(value: string, max = MAX_SUMMARY): string {
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length <= max) {
    return trimmed;
  }
  return `${trimmed.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

function compactList(values: Array<string | null | undefined>, maxItems: number): string[] {
  return Array.from(
    new Set(
      values
        .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
        .map((value) => value.trim())
    )
  ).slice(0, maxItems);
}

function collectTraceIds(items: TargetedRefinementEvidence[]): string[] {
  return compactList(items.flatMap((item) => item.traceIds), 12);
}

function scoreEvidence(kind: TargetedRefinementEvidence["kind"], reasonKind: RefinementReasonKind): number {
  const base: Record<TargetedRefinementEvidence["kind"], number> = {
    terminal_command: 3,
    terminal_output: 3,
    browser_verification: 3,
    verification_signal: 3,
    implicated_file: 2,
    context_pruning: 2,
    patch_preview: 2,
    history_signal: 1,
    tool_governor: 1,
    repo_hint: 1,
    language_hint: 1
  };

  if (reasonKind === "terminal_verification_failed") {
    if (kind === "terminal_command" || kind === "terminal_output" || kind === "verification_signal") {
      return base[kind] + 8;
    }
    if (kind === "implicated_file" || kind === "context_pruning") {
      return base[kind] + 4;
    }
  }

  if (reasonKind === "browser_verification_failed") {
    if (kind === "browser_verification" || kind === "verification_signal") {
      return base[kind] + 8;
    }
    if (kind === "implicated_file" || kind === "context_pruning") {
      return base[kind] + 5;
    }
  }

  if (reasonKind === "partial_verification") {
    if (kind === "verification_signal" || kind === "terminal_command" || kind === "browser_verification") {
      return base[kind] + 7;
    }
  }

  if (reasonKind === "weak_patch_preview" || reasonKind === "parsing_instability") {
    if (kind === "patch_preview" || kind === "context_pruning" || kind === "implicated_file") {
      return base[kind] + 7;
    }
  }

  if (reasonKind === "approval_denial" || reasonKind === "preview_only_stop") {
    if (kind === "history_signal" || kind === "tool_governor") {
      return base[kind] + 8;
    }
  }

  return base[kind];
}

function addEvidence(
  items: TargetedRefinementEvidence[],
  next: TargetedRefinementEvidence | null | undefined
): void {
  if (!next || !next.summary.trim()) {
    return;
  }
  items.push({
    ...next,
    summary: compact(next.summary),
    traceIds: compactList(next.traceIds, 4),
    filePaths: compactList(next.filePaths, 4)
  });
}

function getTerminalOutputSnippet(result: VerificationResult): string {
  const source = result.stderr.trim() || result.stdout.trim() || result.summary;
  return compact(source, 140);
}

function getRepoHint(context: string): string | null {
  const line = context
    .split("\n")
    .map((item) => item.trim())
    .find((item) => item && !item.startsWith("No "));
  return line ? compact(line, 140) : null;
}

export function buildTargetedRefinementInput(input: BuildTargetedRefinementInput): TargetedRefinementInputBundle | null {
  if (input.reasonKind === "none") {
    return null;
  }

  const evidence: TargetedRefinementEvidence[] = [];
  const implicatedFiles = compactList([
    input.patchPreview?.filePath,
    ...(input.contextTrace?.contextPruning?.selectedFiles ?? []),
    ...(input.executionTrace?.selectedContextSources ?? []),
    input.executionTrace?.extraFileRead
  ], MAX_FILES);

  if (input.verificationResult) {
    addEvidence(evidence, {
      kind: "terminal_command",
      source: "verification",
      summary: `${input.verificationResult.command} (exit ${input.verificationResult.exitCode ?? "?"}${input.verificationResult.timedOut ? ", timed out" : ""})`,
      traceIds: [input.verificationResult.trace.traceId],
      filePaths: implicatedFiles
    });
    addEvidence(evidence, {
      kind: "terminal_output",
      source: "verification",
      summary: getTerminalOutputSnippet(input.verificationResult),
      traceIds: [input.verificationResult.trace.traceId],
      filePaths: implicatedFiles
    });
  }

  if (input.browserVerificationResult) {
    addEvidence(evidence, {
      kind: "browser_verification",
      source: "verification",
      summary: compact(
        [
          input.browserVerificationResult.error,
          input.browserVerificationResult.pageStateSummary,
          input.browserVerificationResult.title ? `title=${input.browserVerificationResult.title}` : null,
          input.browserVerificationResult.status !== null ? `status=${input.browserVerificationResult.status}` : null
        ].filter(Boolean).join(" | ")
      ),
      traceIds: [input.browserVerificationResult.trace.traceId],
      filePaths: implicatedFiles.filter((filePath) => /\.(tsx|jsx|ts|js|css|html)$/i.test(filePath))
    });
  }

  if (input.unifiedVerification?.terminal) {
    addEvidence(evidence, {
      kind: "verification_signal",
      source: "verification",
      summary: `Terminal ${input.unifiedVerification.terminal.status}: ${input.unifiedVerification.terminal.summary}`,
      traceIds: compactList([input.unifiedVerification.terminal.traceId], 1),
      filePaths: implicatedFiles
    });
  }

  if (input.unifiedVerification?.browser) {
    addEvidence(evidence, {
      kind: "verification_signal",
      source: "verification",
      summary: `Browser ${input.unifiedVerification.browser.status}: ${input.unifiedVerification.browser.summary}`,
      traceIds: compactList([input.unifiedVerification.browser.traceId], 1),
      filePaths: implicatedFiles.filter((filePath) => /\.(tsx|jsx|ts|js|css|html)$/i.test(filePath))
    });
  }

  if (implicatedFiles.length > 0) {
    addEvidence(evidence, {
      kind: "implicated_file",
      source: "trace",
      summary: `Focus on ${implicatedFiles.join(", ")} from the previous trace/context selection.`,
      traceIds: compactList([input.executionTrace?.traceId ?? null], 1),
      filePaths: implicatedFiles
    });
  }

  if (input.contextTrace?.contextPruning) {
    addEvidence(evidence, {
      kind: "context_pruning",
      source: "trace",
      summary: input.contextTrace.contextPruning.summary,
      traceIds: compactList([input.executionTrace?.traceId ?? null], 1),
      filePaths: input.contextTrace.contextPruning.selectedFiles
    });
  }

  if (input.patchPreview) {
    addEvidence(evidence, {
      kind: "patch_preview",
      source: "patch",
      summary: `Preview confidence ${input.patchPreview.confidence.toFixed(2)} for ${input.patchPreview.filePath}: ${input.patchPreview.rationale}`,
      traceIds: compactList([input.executionTrace?.traceId ?? null], 1),
      filePaths: [input.patchPreview.filePath]
    });
  }

  const repoHint = getRepoHint(input.contextTrace?.repoIntelligenceContext ?? "");
  if (repoHint) {
    addEvidence(evidence, {
      kind: "repo_hint",
      source: "repo",
      summary: repoHint,
      traceIds: compactList([input.executionTrace?.traceId ?? null], 1),
      filePaths: implicatedFiles
    });
  }

  const languageHint = getRepoHint(input.contextTrace?.languageHintContext ?? "");
  if (languageHint) {
    addEvidence(evidence, {
      kind: "language_hint",
      source: "language",
      summary: languageHint,
      traceIds: compactList([input.executionTrace?.traceId ?? null], 1),
      filePaths: implicatedFiles
    });
  }

  const recentTimelineSignal = input.recentTimeline?.slice().reverse().find((event) =>
    /approval|verification|refinement|runtime_error|patch_escalation/i.test(event.type)
  );
  if (recentTimelineSignal) {
    addEvidence(evidence, {
      kind: "history_signal",
      source: "history",
      summary: recentTimelineSignal.summary,
      traceIds: compactList(recentTimelineSignal.traceIds ?? [], 2),
      filePaths: implicatedFiles
    });
  }

  const recentAttempt = input.recentAttempts?.slice().reverse().find((attempt) =>
    Boolean(attempt.blockedReason || attempt.escalationSummary || attempt.refinementSummary)
  );
  if (recentAttempt) {
    addEvidence(evidence, {
      kind: "history_signal",
      source: "history",
      summary: compact(
        recentAttempt.blockedReason
          ?? recentAttempt.escalationSummary
          ?? recentAttempt.refinementSummary
          ?? recentAttempt.outcome
      ),
      traceIds: compactList(recentAttempt.traceIds ?? [], 2),
      filePaths: implicatedFiles
    });
  }

  const gatedAudit = input.toolGovernorAudit?.slice().reverse().find((record) =>
    record.result !== "auto-approved" || /verification|write_file|browser/i.test(record.action)
  );
  if (gatedAudit) {
    addEvidence(evidence, {
      kind: "tool_governor",
      source: "tool_governor",
      summary: `${gatedAudit.action}: ${gatedAudit.result}. ${gatedAudit.reason}`,
      traceIds: [gatedAudit.traceId],
      filePaths: implicatedFiles
    });
  }

  const selectedEvidence = evidence
    .sort((left, right) => scoreEvidence(right.kind, input.reasonKind) - scoreEvidence(left.kind, input.reasonKind))
    .slice(0, MAX_EVIDENCE);

  const selectedVerificationSignals = compactList([
    input.unifiedVerification?.summary,
    input.unifiedVerification?.terminal?.summary,
    input.unifiedVerification?.browser?.summary,
    input.verificationResult ? getTerminalOutputSnippet(input.verificationResult) : null,
    input.browserVerificationResult?.error,
    input.browserVerificationResult?.pageStateSummary
  ], MAX_SIGNALS);

  const focusFiles = compactList([
    ...selectedEvidence.flatMap((item) => item.filePaths),
    ...implicatedFiles
  ], MAX_FILES);

  const reasonLabel = input.reasonKind.replace(/_/g, " ");
  return {
    reasonKind: input.reasonKind,
    refinementInputSummary: compact(
      `Selected ${selectedEvidence.length} bounded evidence items for ${reasonLabel} refinement in the ${input.workflow} workflow.`
    ),
    selectedEvidence,
    implicatedFiles: focusFiles,
    localizedTargets: [],
    selectedSnippets: [],
    selectedRanges: [],
    evidenceToSnippetLinks: [],
    selectedVerificationSignals,
    localizationSummary: "No precise snippet/range localization available yet.",
    refinementContextSummary: compact(
      focusFiles.length > 0
        ? `Keep ${focusFiles.join(", ")} in scope and center the next pass on ${selectedEvidence.map((item) => item.kind).join(", ")} evidence.`
        : `Keep the next pass centered on ${selectedEvidence.map((item) => item.kind).join(", ")} evidence only.`
    ),
    traceIds: collectTraceIds(selectedEvidence)
  };
}
