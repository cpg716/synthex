import { promises as fs } from "node:fs";
import path from "node:path";
import { buildTargetedRefinementInput } from "@synthex/control-model";
import type {
  BrowserVerificationResult,
  ContextTrace,
  ControlModelRefinementDecision,
  EvidenceToSnippetLink,
  ExecutionTrace,
  LocalizedRangeSelection,
  LocalizedRefinementTarget,
  LocalizedSnippetSelection,
  PatchPreview,
  TargetedRefinementEvidenceKind,
  TargetedRefinementInputBundle,
  UnifiedVerificationResult,
  VerificationResult,
  WorkflowKind
} from "@synthex/shared";

type TimelineEventLike = {
  type: string;
  summary: string;
  traceIds: string[];
};

type AttemptRecordLike = {
  outcome: string;
  status: string;
  blockedReason?: string;
  escalationSummary?: string;
  refinementSummary?: string;
  traceIds: string[];
};

type AuditRecordLike = {
  traceId: string;
  action: string;
  result: string;
  reason: string;
};

type FileSnapshot = {
  filePath: string;
  contents: string;
};

type CandidateRange = {
  filePath: string;
  startLine: number | null;
  endLine: number | null;
  approximate: boolean;
  confidence: number;
  summary: string;
  evidenceKinds: TargetedRefinementEvidenceKind[];
  snippetHint?: string | null;
};

const MAX_FILE_SNAPSHOTS = 4;
const MAX_FILE_READ_CHARS = 14_000;
const MAX_LOCALIZED_TARGETS = 3;
const MAX_SNIPPET_CHARS = 240;
const MAX_LINKS = 6;
const MAX_SUMMARY = 180;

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

function isLikelyCodePath(value: string): boolean {
  return /\.(?:[cm]?[jt]sx?|css|scss|html|json|vue)$/i.test(value);
}

function formatRange(startLine: number | null, endLine: number | null, approximate: boolean): string {
  if (startLine === null) {
    return approximate ? "approximate range" : "range unavailable";
  }
  const suffix = approximate ? "~" : "";
  if (endLine === null || endLine === startLine) {
    return `${suffix}${startLine}`;
  }
  return `${suffix}${startLine}-${endLine}`;
}

function countLinesBefore(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}

function extractSnippetByLines(contents: string, startLine: number | null, endLine: number | null): string {
  const lines = contents.split("\n");
  if (startLine === null) {
    return compact(lines.slice(0, 8).join("\n"), MAX_SNIPPET_CHARS);
  }
  const startIndex = Math.max(0, startLine - 2);
  const endIndex = Math.min(lines.length, (endLine ?? startLine) + 2);
  return compact(lines.slice(startIndex, endIndex).join("\n"), MAX_SNIPPET_CHARS);
}

function locateSnippet(contents: string, snippet: string): {
  startLine: number | null;
  endLine: number | null;
  approximate: boolean;
  snippet: string;
} | null {
  const normalized = snippet.trim();
  if (!normalized) {
    return null;
  }

  const directIndex = contents.indexOf(normalized);
  if (directIndex >= 0) {
    const startLine = countLinesBefore(contents, directIndex);
    const endLine = startLine + Math.max(0, normalized.split("\n").length - 1);
    return {
      startLine,
      endLine,
      approximate: false,
      snippet: compact(normalized, MAX_SNIPPET_CHARS)
    };
  }

  const anchor = normalized
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length >= 8)
    .sort((left, right) => right.length - left.length)[0];

  if (!anchor) {
    return null;
  }

  const anchorIndex = contents.indexOf(anchor);
  if (anchorIndex < 0) {
    return null;
  }

  const startLine = countLinesBefore(contents, anchorIndex);
  return {
    startLine,
    endLine: startLine + Math.max(0, Math.min(normalized.split("\n").length, 4) - 1),
    approximate: true,
    snippet: compact(anchor, MAX_SNIPPET_CHARS)
  };
}

function resolveCandidatePath(rawPath: string, repoPath: string | undefined): string | null {
  if (!isLikelyCodePath(rawPath)) {
    return null;
  }
  if (path.isAbsolute(rawPath)) {
    return rawPath;
  }
  if (!repoPath) {
    return null;
  }
  return path.resolve(repoPath, rawPath);
}

function extractFileLineRefs(text: string, repoPath: string | undefined): Array<{
  filePath: string;
  startLine: number | null;
  endLine: number | null;
}> {
  const matches = Array.from(
    text.matchAll(/((?:\/|\.{1,2}\/)?[A-Za-z0-9_./-]+\.(?:[cm]?[jt]sx?|css|scss|html|json|vue)):(\d+)(?::(\d+))?/g)
  );

  return matches
    .map((match) => {
      const filePath = resolveCandidatePath(match[1] ?? "", repoPath);
      if (!filePath) {
        return null;
      }
      const line = Number.parseInt(match[2] ?? "", 10);
      const columnOrEnd = match[3] ? Number.parseInt(match[3], 10) : null;
      return {
        filePath,
        startLine: Number.isFinite(line) ? line : null,
        endLine: Number.isFinite(columnOrEnd ?? Number.NaN) && (columnOrEnd ?? 0) >= line ? columnOrEnd : line
      };
    })
    .filter((item): item is { filePath: string; startLine: number | null; endLine: number | null } => Boolean(item));
}

function pickBrowserTokens(result: BrowserVerificationResult | null | undefined): string[] {
  return compactList([
    result?.title ?? null,
    ...(result?.pageState.headings ?? []),
    ...(result?.pageState.links ?? []),
    result?.error ?? null,
    result?.pageState.textSnippet ?? null
  ], 6)
    .flatMap((value) => value.split(/[^A-Za-z0-9_-]+/))
    .map((token) => token.trim())
    .filter((token) => token.length >= 5)
    .slice(0, 10);
}

function locateBrowserToken(contents: string, tokens: string[]): {
  startLine: number | null;
  endLine: number | null;
  approximate: boolean;
  snippet: string;
  token: string;
} | null {
  const lines = contents.split("\n");
  for (const token of tokens) {
    const lineIndex = lines.findIndex((line) => line.toLowerCase().includes(token.toLowerCase()));
    if (lineIndex >= 0) {
      const startLine = lineIndex + 1;
      return {
        startLine,
        endLine: startLine,
        approximate: true,
        snippet: compact(lines.slice(Math.max(0, lineIndex - 1), Math.min(lines.length, lineIndex + 2)).join("\n"), MAX_SNIPPET_CHARS),
        token
      };
    }
  }
  return null;
}

async function loadSnapshots(repoPath: string | undefined, filePaths: string[]): Promise<FileSnapshot[]> {
  const candidates = compactList(filePaths, MAX_FILE_SNAPSHOTS);
  const snapshots = await Promise.all(candidates.map(async (filePath) => {
    const resolved = resolveCandidatePath(filePath, repoPath) ?? filePath;
    try {
      const contents = await fs.readFile(resolved, "utf8");
      return {
        filePath: resolved,
        contents: contents.slice(0, MAX_FILE_READ_CHARS)
      };
    } catch {
      return null;
    }
  }));

  return snapshots.filter((item): item is FileSnapshot => Boolean(item));
}

function toTarget(snapshot: FileSnapshot, candidate: CandidateRange): LocalizedRefinementTarget {
  return {
    filePath: snapshot.filePath,
    snippet: candidate.snippetHint
      ? compact(candidate.snippetHint, MAX_SNIPPET_CHARS)
      : extractSnippetByLines(snapshot.contents, candidate.startLine, candidate.endLine),
    startLine: candidate.startLine,
    endLine: candidate.endLine,
    approximate: candidate.approximate,
    confidence: Math.max(0, Math.min(1, candidate.confidence)),
    summary: compact(candidate.summary),
    evidenceKinds: candidate.evidenceKinds.slice(0, 3)
  };
}

function dedupeTargets(targets: LocalizedRefinementTarget[]): LocalizedRefinementTarget[] {
  return Array.from(
    new Map(
      targets.map((target) => [
        `${target.filePath}:${target.startLine ?? "?"}:${target.endLine ?? "?"}:${target.approximate}`,
        target
      ])
    ).values()
  );
}

function buildLocalization(
  bundle: TargetedRefinementInputBundle,
  input: {
    repoPath?: string;
    entryFile?: string;
    verificationResult?: VerificationResult | null;
    browserVerificationResult?: BrowserVerificationResult | null;
    patchPreview?: PatchPreview | null;
  },
  snapshots: FileSnapshot[]
): Pick<
  TargetedRefinementInputBundle,
  "localizedTargets" | "selectedSnippets" | "selectedRanges" | "evidenceToSnippetLinks" | "localizationSummary" | "refinementContextSummary"
> {
  const candidateRanges: CandidateRange[] = [];
  const snapshotMap = new Map(snapshots.map((snapshot) => [snapshot.filePath, snapshot]));
  const pushCandidate = (candidate: CandidateRange | null): void => {
    if (!candidate) {
      return;
    }
    if (!snapshotMap.has(candidate.filePath)) {
      return;
    }
    candidateRanges.push(candidate);
  };

  if (input.verificationResult) {
    const terminalRefs = extractFileLineRefs(
      `${input.verificationResult.stderr}\n${input.verificationResult.stdout}\n${input.verificationResult.summary}`,
      input.repoPath
    );
    for (const ref of terminalRefs) {
      pushCandidate({
        filePath: ref.filePath,
        startLine: ref.startLine,
        endLine: ref.endLine,
        approximate: false,
        confidence: 0.96,
        summary: `Terminal verification pointed at ${path.basename(ref.filePath)}:${formatRange(ref.startLine, ref.endLine, false)}.`,
        evidenceKinds: ["terminal_output", "verification_signal"]
      });
    }
  }

  for (const evidence of bundle.selectedEvidence) {
    const refs = extractFileLineRefs(evidence.summary, input.repoPath);
    for (const ref of refs) {
      pushCandidate({
        filePath: ref.filePath,
        startLine: ref.startLine,
        endLine: ref.endLine,
        approximate: evidence.kind !== "terminal_output",
        confidence: evidence.kind === "terminal_output" ? 0.92 : 0.82,
        summary: `${evidence.kind} linked ${path.basename(ref.filePath)}:${formatRange(ref.startLine, ref.endLine, evidence.kind !== "terminal_output")}.`,
        evidenceKinds: [evidence.kind]
      });
    }
  }

  if (input.patchPreview) {
    const patchFile = resolveCandidatePath(input.patchPreview.filePath, input.repoPath) ?? input.patchPreview.filePath;
    const patchSnapshot = snapshotMap.get(patchFile);
    if (patchSnapshot) {
      const located = locateSnippet(
        patchSnapshot.contents,
        input.patchPreview.afterSnippet !== input.patchPreview.beforeSnippet
          ? input.patchPreview.afterSnippet
          : input.patchPreview.beforeSnippet
      );
      if (located) {
        pushCandidate({
          filePath: patchSnapshot.filePath,
          startLine: located.startLine,
          endLine: located.endLine,
          approximate: located.approximate,
          confidence: input.patchPreview.confidence >= 0.72 ? 0.8 : 0.88,
          summary: `Patch preview anchored ${path.basename(patchSnapshot.filePath)}:${formatRange(located.startLine, located.endLine, located.approximate)}.`,
          evidenceKinds: ["patch_preview"],
          snippetHint: located.snippet
        });
      }
    }
  }

  if (input.browserVerificationResult) {
    const browserTokens = pickBrowserTokens(input.browserVerificationResult);
    const uiSnapshots = snapshots.filter((snapshot) => /\.(?:[jt]sx?|css|scss|html|vue)$/i.test(snapshot.filePath));
    for (const snapshot of uiSnapshots) {
      const located = locateBrowserToken(snapshot.contents, browserTokens);
      if (!located) {
        continue;
      }
      pushCandidate({
        filePath: snapshot.filePath,
        startLine: located.startLine,
        endLine: located.endLine,
        approximate: true,
        confidence: 0.76,
        summary: `Browser verification aligned with ${path.basename(snapshot.filePath)}:${formatRange(located.startLine, located.endLine, true)} via "${located.token}".`,
        evidenceKinds: ["browser_verification", "verification_signal"],
        snippetHint: located.snippet
      });
    }
  }

  if (candidateRanges.length === 0 && snapshots[0]) {
    const fallback = snapshots[0];
    pushCandidate({
      filePath: fallback.filePath,
      startLine: 1,
      endLine: Math.min(fallback.contents.split("\n").length, 4),
      approximate: true,
      confidence: 0.42,
      summary: `Fallback localization kept ${path.basename(fallback.filePath)} as the precision target.`,
      evidenceKinds: compactList(bundle.selectedEvidence.map((item) => item.kind), 2) as TargetedRefinementEvidenceKind[]
    });
  }

  const localizedTargets = dedupeTargets(
    candidateRanges
      .sort((left, right) => right.confidence - left.confidence)
      .slice(0, MAX_LOCALIZED_TARGETS)
      .map((candidate) => toTarget(snapshotMap.get(candidate.filePath)!, candidate))
  );

  const selectedSnippets: LocalizedSnippetSelection[] = localizedTargets.map((target) => ({
    filePath: target.filePath,
    snippet: target.snippet,
    startLine: target.startLine,
    endLine: target.endLine,
    approximate: target.approximate
  }));

  const selectedRanges: LocalizedRangeSelection[] = localizedTargets.map((target) => ({
    filePath: target.filePath,
    startLine: target.startLine,
    endLine: target.endLine,
    approximate: target.approximate,
    reason: target.summary
  }));

  const evidenceToSnippetLinks: EvidenceToSnippetLink[] = localizedTargets
    .flatMap((target) => target.evidenceKinds.map((evidenceKind) => ({
      evidenceKind,
      filePath: target.filePath,
      startLine: target.startLine,
      endLine: target.endLine,
      summary: target.summary
    })))
    .slice(0, MAX_LINKS);

  const localizationSummary = localizedTargets.length > 0
    ? compact(
        `Localized ${localizedTargets.length} snippet target${localizedTargets.length === 1 ? "" : "s"}: ${localizedTargets
          .map((target) => `${path.basename(target.filePath)}:${formatRange(target.startLine, target.endLine, target.approximate)}`)
          .join(", ")}.`
      )
    : "No precise snippet/range localization available; keep the next pass at the file level only.";

  const refinementContextSummary = localizedTargets.length > 0
    ? compact(
        `Keep ${compactList(localizedTargets.map((target) => target.filePath), 3).join(", ")} in scope and center the next pass on ${localizedTargets
          .map((target) => `${path.basename(target.filePath)}:${formatRange(target.startLine, target.endLine, target.approximate)}`)
          .join(", ")}.`
      )
    : bundle.refinementContextSummary;

  return {
    localizedTargets,
    selectedSnippets,
    selectedRanges,
    evidenceToSnippetLinks,
    localizationSummary,
    refinementContextSummary
  };
}

export async function buildVerificationAwareRefinementInput(input: {
  workflow: WorkflowKind;
  repoPath?: string;
  entryFile?: string;
  reasonKind: ControlModelRefinementDecision["reasonKind"];
  verificationResult?: VerificationResult | null;
  browserVerificationResult?: BrowserVerificationResult | null;
  unifiedVerification?: UnifiedVerificationResult | null;
  executionTrace?: ExecutionTrace | null;
  contextTrace?: ContextTrace | null;
  timeline?: TimelineEventLike[];
  attempts?: AttemptRecordLike[];
  toolGovernorAudit?: AuditRecordLike[];
  patchPreview?: PatchPreview | null;
}): Promise<TargetedRefinementInputBundle | null> {
  const bundle = buildTargetedRefinementInput({
    workflow: input.workflow,
    reasonKind: input.reasonKind,
    verificationResult: input.verificationResult ?? null,
    browserVerificationResult: input.browserVerificationResult ?? null,
    unifiedVerification: input.unifiedVerification ?? null,
    executionTrace: input.executionTrace ?? null,
    contextTrace: input.contextTrace ?? null,
    recentTimeline: input.timeline?.slice(-8).map((event) => ({
      type: event.type,
      summary: event.summary,
      traceIds: event.traceIds
    })),
    recentAttempts: input.attempts?.slice(-4).map((attempt) => ({
      outcome: attempt.outcome,
      status: attempt.status,
      blockedReason: attempt.blockedReason,
      escalationSummary: attempt.escalationSummary,
      refinementSummary: attempt.refinementSummary,
      traceIds: attempt.traceIds
    })),
    toolGovernorAudit: input.toolGovernorAudit?.slice(-10).map((record) => ({
      traceId: record.traceId,
      action: record.action,
      result: record.result,
      reason: record.reason
    })),
    patchPreview: input.patchPreview ?? null
  });

  if (!bundle) {
    return null;
  }

  const snapshots = await loadSnapshots(input.repoPath, [
    ...(bundle.implicatedFiles ?? []),
    input.patchPreview?.filePath ?? null,
    input.entryFile ?? null
  ].filter((value): value is string => Boolean(value)));
  const localization = buildLocalization(bundle, input, snapshots);

  return {
    ...bundle,
    ...localization
  };
}
