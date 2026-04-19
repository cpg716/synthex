import assert from "node:assert/strict";
import test from "node:test";
import {
  buildApplySummary,
  buildHistoryFilterOptions,
  buildSummaryCards,
  buildTimelineStory,
  buildVerificationSummary,
  compactPath,
  createDefaultHistoryFilter,
  filterHistory,
  historyFilterHasValue
} from "./presentation.js";
import type { PlanResponse, SessionAttempt, SessionTimelineEvent } from "./api/client";

const attempts: SessionAttempt[] = [
  {
    id: "attempt-1",
    sessionId: "sess-1",
    attemptNumber: 1,
    trigger: "initial_plan",
    reason: "Initial plan generated.",
    status: "awaiting_approval",
    outcome: "Awaiting approval to apply 2 files.",
    startedAt: "2026-04-19T00:00:00.000Z",
    updatedAt: "2026-04-19T00:00:01.000Z",
    eventIds: ["evt-1"],
    traceIds: ["trace-1"]
  }
];

const timeline: SessionTimelineEvent[] = [
  {
    id: "evt-1",
    sessionId: "sess-1",
    timestamp: "2026-04-19T00:00:00.000Z",
    type: "approval_requested",
    summary: "Approval requested to apply 2 files.",
    payload: {
      filePath: "/repo/src/entry.ts"
    },
    traceIds: ["trace-1"],
    source: "session-history-v1"
  },
  {
    id: "evt-2",
    sessionId: "sess-1",
    timestamp: "2026-04-19T00:00:02.000Z",
    type: "remediation_verification_hint_selected",
    summary: "Terminal verification is preferred for helper.ts.",
    payload: {
      filePath: "/repo/src/helper.ts"
    },
    traceIds: ["trace-2"],
    source: "session-history-v1"
  }
];

const result: PlanResponse = {
  sessionId: "sess-1",
  sessionStatus: "applied",
  workflowProfile: {
    name: "bugfix",
    autonomyLevel: "balanced",
    applyMode: "approval_gated",
    executionBudget: { maxSteps: 2, allowGrep: true, allowExtraFileRead: true },
    verificationDefaults: { terminal: "required", browser: "optional" },
    reasons: ["Fix-oriented workflow expects stronger verification before confidence is high."]
  },
  verificationPolicy: {
    workflow: "bugfix",
    terminal: "required",
    browser: "optional",
    applyMode: "approval_gated",
    autonomyLevel: "balanced",
    reasons: ["Fix-oriented workflow expects stronger verification before confidence is high."]
  },
  unifiedVerification: {
    overallStatus: "partial",
    verificationDecision: "incomplete",
    policyDecision: {
      workflow: "bugfix",
      terminal: "required",
      browser: "optional",
      applyMode: "approval_gated",
      autonomyLevel: "balanced",
      reasons: ["Fix-oriented workflow expects stronger verification before confidence is high."]
    },
    terminal: {
      ran: true,
      requirement: "required",
      status: "pass",
      summary: "Terminal verification passed.",
      traceId: "trace-terminal",
      source: "terminal"
    },
    browser: {
      ran: false,
      requirement: "optional",
      status: "not_run",
      summary: "Browser verification not run.",
      traceId: null,
      source: "browser"
    },
    reasons: ["Focused verification is still incomplete."],
    summary: "Verification partially complete.",
    traceIds: ["trace-terminal"],
    sourceReferences: ["workflow:bugfix"],
    source: "verification-policy-v1"
  },
  controlModel: {
    selectedWorkflow: "bugfix",
    classification: {
      workflow: "bugfix",
      confidence: 0.8,
      rationale: "bugfix"
    },
    promptShape: {
      rewrittenTask: "task",
      constraints: ["Prefer minimal changes"],
      likelyTargets: ["/repo/src/entry.ts"],
      suggestedTools: ["read_file"]
    },
    contextPruning: null,
    autonomyHints: {
      previewPreference: "approval_gated",
      preferRepoIntelligence: true,
      preferGrep: true,
      preferVerificationMode: "terminal_first",
      retryBias: "tighten_context",
      stopAfterPreview: false,
      rationale: ["workflow"],
      summary: "Autonomy favors approval-gated execution."
    },
    retryStrategy: null,
    refinementDecision: null,
    escalationDecision: null,
    targetedRefinement: null as never
  },
  plan: {
    summary: "summary",
    assumptions: [],
    candidateFiles: [],
    steps: [],
    risks: [],
    confidence: 0.5
  },
  patchPreview: null,
  patchApplyResult: {
    filesAttempted: ["/repo/src/entry.ts", "/repo/src/helper.ts"],
    filesApplied: ["/repo/src/entry.ts"],
    filesSkipped: ["/repo/src/helper.ts"],
    conflicts: [
      {
        filePath: "/repo/src/helper.ts",
        kind: "missing_anchor",
        reason: "beforeSnippet anchor was not found in the target file."
      }
    ],
    results: [],
    summary: "Applied 1 of 2 file patches; 1 skipped due to conflicts.",
    partial: true,
    traceId: "trace-apply",
    source: "patch-apply-v1"
  },
  remediation: {
    filesApplied: ["/repo/src/entry.ts"],
    unresolvedFiles: ["/repo/src/helper.ts"],
    summary: "/repo/src/helper.ts still needs attention after safe apply.",
    remediationFiles: [
      {
        filePath: "/repo/src/helper.ts",
        conflictKind: "missing_anchor",
        refusalReason: "beforeSnippet anchor was not found in the target file.",
        explanation: "The preview anchor drifted.",
        suggestedNextStep: "Request file-scoped approval.",
        rePreviewAllowed: false,
        evidenceSummary: "anchor matches=0",
        followUp: {
          filePath: "/repo/src/helper.ts",
          sourcePatch: null,
          approval: {
            approvalId: null,
            status: "not_requested",
            allowed: true,
            action: "write_file_remediation",
            summary: "Approval is available.",
            source: "patch-remediation-approval-v1"
          },
          secondApplyAllowed: false,
          applyOutcome: null,
          verification: {
            filePath: "/repo/src/helper.ts",
            selectedMode: "terminal",
            modesUsed: ["terminal"],
            attempted: true,
            status: "pass",
            summary: "Focused re-verification passed for helper.ts.",
            evidenceSummary: "Verification passed.",
            selectedVerificationHints: {
              filePath: "/repo/src/helper.ts",
              fileLanguage: "typescript",
              workspaceScope: "apps/worker",
              suggestedModes: ["terminal"],
              uiVerificationPreference: "terminal_preferred",
              likelyTestCommand: null,
              likelyLintCommand: null,
              likelyTypecheckCommand: "npm --prefix '/repo/apps/worker' run typecheck",
              selectedTerminalCommand: "npm --prefix '/repo/apps/worker' run typecheck",
              relatedFiles: ["apps/worker/src/entry.ts"],
              confidence: 0.8,
              summary: "Terminal verification is preferred for helper.ts.",
              rationale: ["language=typescript", "workspace=apps/worker"],
              source: "patch-remediation-verification-hints-v1"
            },
            verificationHintSummary: "Terminal verification is preferred for helper.ts.",
            selectionReason: "Chose terminal verification because helper.ts maps to apps/worker and exposes a bounded verification script.",
            resolved: true,
            terminalCommand: "npm --prefix '/repo/apps/worker' run typecheck",
            terminalTraceId: "trace-remediation-verify",
            browserUrl: null,
            browserTraceId: null,
            source: "patch-remediation-verification-v1"
          },
          resolved: true,
          rationale: "This file can be closed."
        }
      }
    ],
    rePreviewAvailable: false,
    rePreviewReason: "Focused re-preview already generated.",
    source: "patch-remediation-v1"
  },
  remediationSummary: "/repo/src/helper.ts still needs attention after safe apply.",
  remediationFiles: [],
  rePreviewAvailable: false,
  rePreviewResult: null,
  targetedRefinement: null,
  refinementDecision: null,
  escalationDecision: null,
  refinementAttempted: false,
  moreActionBlocked: false,
  selectedEvidence: [],
  implicatedFiles: [],
  localizedTargets: [],
  selectedSnippets: [],
  selectedRanges: [],
  evidenceToSnippetLinks: [],
  selectedVerificationSignals: ["Focused verification is still incomplete."],
  localizationSummary: null,
  refinementContextSummary: null,
  verificationResult: null,
  browserVerificationResult: null,
  executionTrace: null,
  contextTrace: null,
  toolGovernorAudit: [],
  pendingApproval: null,
  recentHistory: { attempts, timeline }
};

test("presentation helpers build compact debugger summaries", () => {
  const verification = buildVerificationSummary(result);
  const apply = buildApplySummary(result, []);
  const cards = buildSummaryCards(result, [], attempts, timeline);
  const story = buildTimelineStory(timeline, attempts);

  assert.equal(verification.selectedMode, "terminal");
  assert.equal(apply.status, "partial");
  assert.equal(apply.nextAction, "Request file-scoped approval for the unresolved file.");
  assert.equal(cards[1]?.value, "pass · terminal");
  assert.equal(cards[3]?.value, "1 open / 1 resolved");
  assert.equal(story[0]?.category, "approval");
  assert.equal(story[0]?.attemptNumber, 1);
  assert.equal(story[0]?.jumpTarget?.sectionId, "raw-tool-governor-audit");
  assert.deepEqual(story[1]?.files, ["repo/src/helper.ts"]);
  assert.equal(story[1]?.jumpTarget?.sectionId, "focused-remediation-verification");
  assert.equal(compactPath("/repo/apps/worker/src/helper.ts"), "worker/src/helper.ts");
});

test("history helpers build filters and narrow timeline slices", () => {
  const story = buildTimelineStory(timeline, attempts);
  const options = buildHistoryFilterOptions(story, attempts);
  const filter = createDefaultHistoryFilter();

  assert.equal(historyFilterHasValue(filter), false);
  assert.equal(options.categories.some((option) => option.value === "approval"), true);
  assert.equal(options.files[0]?.value, "repo/src/entry.ts");

  const filteredByCategory = filterHistory(story, attempts, {
    ...filter,
    category: "verification"
  });
  assert.equal(filteredByCategory.timeline.length, 1);
  assert.equal(filteredByCategory.timeline[0]?.type, "remediation_verification_hint_selected");
  assert.equal(filteredByCategory.timeline[0]?.jumpTarget?.sectionId, "focused-remediation-verification");

  const filteredByFile = filterHistory(story, attempts, {
    ...filter,
    file: "repo/src/helper.ts"
  });
  assert.equal(filteredByFile.timeline.length, 1);
  assert.equal(filteredByFile.summary.includes("file repo/src/helper.ts"), true);

  const filteredByStatus = filterHistory(story, attempts, {
    ...filter,
    status: "pending"
  });
  assert.equal(filteredByStatus.timeline[0]?.status, "pending");
  assert.equal(historyFilterHasValue({ ...filter, status: "pending" }), true);
});
