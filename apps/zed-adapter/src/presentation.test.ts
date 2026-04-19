import assert from "node:assert/strict";
import test from "node:test";
import { buildZedResultPresentation } from "./presentation.js";
import type { PatchRemediationSummaryShape, SessionRecentHistoryShape, UnifiedVerificationShape, WorkflowProfileShape } from "./types.js";

const workflowProfile: WorkflowProfileShape = {
  name: "bugfix",
  autonomyLevel: "balanced",
  applyMode: "approval_gated",
  executionBudget: {
    maxSteps: 2,
    allowGrep: true,
    allowExtraFileRead: true
  },
  verificationDefaults: {
    terminal: "required",
    browser: "optional"
  },
  reasons: ["Fix-oriented workflow expects stronger verification before confidence is high."]
};

const unifiedVerification: UnifiedVerificationShape = {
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
};

const remediation: PatchRemediationSummaryShape = {
  filesApplied: ["/repo/a.ts"],
  unresolvedFiles: ["/repo/b.ts"],
  summary: "/repo/b.ts still needs attention after safe apply.",
  remediationFiles: [
    {
      filePath: "/repo/b.ts",
      conflictKind: "missing_anchor",
      refusalReason: "beforeSnippet anchor was not found in the target file.",
      explanation: "The preview anchor drifted.",
      suggestedNextStep: "Request file-scoped approval.",
      rePreviewAllowed: false,
      evidenceSummary: "anchor matches=0",
      followUp: {
        filePath: "/repo/b.ts",
        sourcePatch: null,
        approval: {
          approvalId: null,
          status: "not_requested",
          allowed: true,
          action: "write_file_remediation",
          summary: "Approval is available for this focused file.",
          source: "patch-remediation-approval-v1"
        },
        secondApplyAllowed: false,
        applyOutcome: null,
        verification: {
          filePath: "/repo/b.ts",
          selectedMode: "terminal",
          modesUsed: ["terminal"],
          attempted: true,
          status: "pass",
          summary: "Focused re-verification passed for b.ts.",
          evidenceSummary: "Verification passed.",
          selectedVerificationHints: {
            filePath: "/repo/b.ts",
            fileLanguage: "typescript",
            workspaceScope: "apps/agent-server",
            suggestedModes: ["terminal"],
            uiVerificationPreference: "terminal_preferred",
            likelyTestCommand: null,
            likelyLintCommand: "npm --prefix '/repo/apps/agent-server' run lint",
            likelyTypecheckCommand: "npm --prefix '/repo/apps/agent-server' run typecheck",
            selectedTerminalCommand: "npm --prefix '/repo/apps/agent-server' run typecheck",
            relatedFiles: ["apps/agent-server/src/routes/sessions.ts"],
            confidence: 0.8,
            summary: "Terminal verification is preferred for b.ts.",
            rationale: ["language=typescript", "workspace=apps/agent-server"],
            source: "patch-remediation-verification-hints-v1"
          },
          verificationHintSummary: "Terminal verification is preferred for b.ts.",
          selectionReason: "Chose terminal verification because b.ts maps to apps/agent-server and exposes a bounded verification script.",
          resolved: true,
          terminalCommand: "npm --prefix '/repo/apps/agent-server' run typecheck",
          terminalTraceId: "trace-remediation-verify",
          browserUrl: null,
          browserTraceId: null,
          source: "patch-remediation-verification-v1"
        },
        resolved: true,
        rationale: "This file can be closed without reopening the session."
      }
    }
  ],
  rePreviewAvailable: false,
  rePreviewReason: "Focused re-preview already generated.",
  source: "patch-remediation-v1"
};

const recentHistory: SessionRecentHistoryShape = {
  attempts: [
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
  ],
  timeline: [
    {
      id: "evt-1",
      sessionId: "sess-1",
      timestamp: "2026-04-19T00:00:00.000Z",
      type: "approval_requested",
      summary: "Approval requested to apply 2 files.",
      payload: {},
      traceIds: ["trace-1"],
      source: "session-history-v1"
    },
    {
      id: "evt-2",
      sessionId: "sess-1",
      timestamp: "2026-04-19T00:00:02.000Z",
      type: "remediation_verification_hint_selected",
      summary: "Terminal verification is preferred for b.ts.",
      payload: {},
      traceIds: ["trace-2"],
      source: "session-history-v1"
    }
  ]
};

test("buildZedResultPresentation creates compact, stable summaries", () => {
  const presentation = buildZedResultPresentation({
    workflowProfile,
    unifiedVerification,
    patchApplySummary: "Applied 1 of 2 file patches; 1 skipped due to conflicts.",
    patchApplyResult: {
      filesApplied: ["/repo/a.ts"],
      filesSkipped: ["/repo/b.ts"]
    },
    remediation,
    pendingApprovalCount: 1,
    recentHistory,
    message: "Applied 1 of 2 file patches; 1 skipped due to conflicts."
  });

  assert.equal(presentation.overview.workflowLabel, "bugfix · approval gated");
  assert.equal(presentation.overview.approvalLabel, "1 approval waiting");
  assert.equal(presentation.overview.remediationLabel, "1 file still needs attention");
  assert.equal(presentation.verification.selectedMode, "terminal");
  assert.equal(presentation.verification.rationale, "Chose terminal verification because b.ts maps to apps/agent-server and exposes a bounded verification script.");
  assert.equal(presentation.apply.status, "partial");
  assert.equal(presentation.apply.nextAction, "Respond to the pending approval gate.");
  assert.equal(presentation.history.approvalEventCount, 1);
  assert.equal(presentation.history.remediationEventCount, 1);
  assert.equal(presentation.history.drilldown.categories.some((item) => item.key === "approval"), true);
  assert.equal(presentation.history.drilldown.attemptNumbers[0], 1);
  assert.equal(presentation.history.drilldown.jumpTargets.some((item) => item.key === "verification"), true);
});
