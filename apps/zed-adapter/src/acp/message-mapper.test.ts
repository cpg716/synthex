import assert from "node:assert/strict";
import test from "node:test";
import { mapPlanResponseToZed, mapResumeResponseToZed } from "./message-mapper.js";
import type { AgentPlanResponse, AgentResumeResponse } from "../types.js";

const planResponse: AgentPlanResponse = {
  sessionId: "sess-1",
  sessionStatus: "awaiting_approval",
  workflowProfile: {
    name: "bugfix",
    autonomyLevel: "balanced",
    applyMode: "approval_gated",
    executionBudget: { maxSteps: 2, allowGrep: true, allowExtraFileRead: true },
    verificationDefaults: { terminal: "required", browser: "optional" },
    reasons: ["test"]
  },
  verificationPolicy: {
    workflow: "bugfix",
    terminal: "required",
    browser: "optional",
    applyMode: "approval_gated",
    autonomyLevel: "balanced",
    reasons: ["test"]
  },
  unifiedVerification: {
    overallStatus: "not_run",
    verificationDecision: "not_run",
    policyDecision: {
      workflow: "bugfix",
      terminal: "required",
      browser: "optional",
      applyMode: "approval_gated",
      autonomyLevel: "balanced",
      reasons: ["test"]
    },
    terminal: null,
    browser: null,
    reasons: ["test"],
    summary: "Verification not run.",
    traceIds: [],
    sourceReferences: ["workflow:bugfix"],
    source: "verification-policy-v1"
  },
  classification: {
    workflow: "bugfix",
    confidence: 0.8,
    rationale: "test"
  },
  promptShape: {
    rewrittenTask: "task",
    constraints: ["Prefer minimal changes"],
    likelyTargets: [],
    suggestedTools: ["read_file"]
  },
  controlModel: {
    selectedWorkflow: "bugfix",
    classification: {
      workflow: "bugfix",
      confidence: 0.8,
      rationale: "test"
    },
    promptShape: {
      rewrittenTask: "task",
      constraints: ["Prefer minimal changes"],
      likelyTargets: [],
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
      rationale: ["test"],
      summary: "autonomy"
    },
    retryStrategy: null,
    refinementDecision: null,
    escalationDecision: null,
    targetedRefinement: null
  },
  refinementDecision: null,
  escalationDecision: null,
  refinementAttempted: false,
  moreActionBlocked: false,
  plan: {
    summary: "s",
    assumptions: [],
    candidateFiles: [],
    steps: ["a"],
    risks: [],
    confidence: 0.5
  },
  patchPreview: null,
  patchApplyResult: null,
  remediation: null,
  remediationSummary: null,
  remediationFiles: [],
  rePreviewAvailable: false,
  rePreviewResult: null,
  verificationResult: null,
  browserVerificationResult: null,
  executionTrace: null,
  contextTrace: null,
  toolGovernorAudit: [],
  pendingApproval: null,
  recentHistory: {
    timeline: [],
    attempts: []
  }
};

test("mapPlanResponseToZed maps plan+trace+audit fields", () => {
  const mapped = mapPlanResponseToZed(planResponse);
  assert.equal(mapped.sessionId, "sess-1");
  assert.equal(mapped.sessionStatus, "awaiting_approval");
  assert.equal(mapped.workflowProfile.name, "bugfix");
  assert.equal(mapped.controlModel?.selectedWorkflow, "bugfix");
  assert.equal(mapped.refinementAttempted, false);
  assert.deepEqual(mapped.plan.steps, ["a"]);
  assert.equal(mapped.patchApplyResult, null);
  assert.equal(mapped.rePreviewAvailable, false);
  assert.deepEqual(mapped.recentHistory.timeline, []);
  assert.equal(mapped.presentation.overview.workflowLabel, "bugfix · approval gated");
  assert.equal(mapped.presentation.history.drilldown.jumpTargets.some((item) => item.key === "audit"), false);
});

test("mapResumeResponseToZed maps latest result fields", () => {
  const resumeResponse: AgentResumeResponse = {
    sessionId: "sess-1",
    status: "applied",
    applied: true,
    message: "ok",
    workflowProfile: planResponse.workflowProfile,
    controlModel: planResponse.controlModel,
    unifiedVerification: planResponse.unifiedVerification,
    verificationResult: null,
    browserVerificationResult: null,
    pendingApprovals: [],
    recentHistory: {
      timeline: [],
      attempts: []
    },
    latestResult: {
      classification: planResponse.classification,
      workflowProfile: planResponse.workflowProfile,
      verificationPolicy: planResponse.verificationPolicy,
      unifiedVerification: planResponse.unifiedVerification,
      promptShape: planResponse.promptShape,
      controlModel: planResponse.controlModel,
      targetedRefinement: null,
      refinementDecision: null,
      escalationDecision: null,
      refinementAttempted: false,
      moreActionBlocked: false,
      plan: planResponse.plan,
      patchPreview: null,
      patchApplyResult: null,
      remediation: null,
      remediationSummary: null,
      remediationFiles: [],
      rePreviewAvailable: false,
      rePreviewResult: null,
      verificationResult: null,
      browserVerificationResult: null,
      executionTrace: null,
      contextTrace: null,
      toolGovernorAudit: [],
      recentHistory: {
        timeline: [],
        attempts: []
      }
    }
  };

  const mapped = mapResumeResponseToZed(resumeResponse);
  assert.equal(mapped.applied, true);
  assert.equal(mapped.unifiedVerification.overallStatus, "not_run");
  assert.equal(mapped.controlModel?.selectedWorkflow, "bugfix");
  assert.equal(mapped.latest?.plan.summary, "s");
  assert.equal(mapped.patchApplyResult, null);
  assert.equal(mapped.latest?.patchApplyResult, null);
  assert.equal(mapped.rePreviewAvailable, false);
  assert.deepEqual(mapped.recentHistory.attempts, []);
  assert.equal(mapped.presentation.history.timelineEventCount, 0);
  assert.equal(Array.isArray(mapped.presentation.history.drilldown.jumpTargets), true);
});

test("mapPlanResponseToZed maps localization summaries", () => {
  const response: AgentPlanResponse = {
    ...planResponse,
    targetedRefinement: {
      reasonKind: "terminal_verification_failed",
      refinementInputSummary: "Selected targeted failure evidence.",
      selectedEvidence: [
        {
          kind: "terminal_output",
          source: "verification",
          summary: "auth.ts:14 failed",
          traceIds: ["verify-1"],
          filePaths: ["/repo/auth.ts"]
        }
      ],
      implicatedFiles: ["/repo/auth.ts"],
      localizedTargets: [
        {
          filePath: "/repo/auth.ts",
          snippet: "return user.name;",
          startLine: 14,
          endLine: 14,
          approximate: false,
          confidence: 0.95,
          summary: "Terminal verification pointed at auth.ts:14.",
          evidenceKinds: ["terminal_output"]
        }
      ],
      selectedSnippets: [
        {
          filePath: "/repo/auth.ts",
          snippet: "return user.name;",
          startLine: 14,
          endLine: 14,
          approximate: false
        }
      ],
      selectedRanges: [
        {
          filePath: "/repo/auth.ts",
          startLine: 14,
          endLine: 14,
          approximate: false,
          reason: "Terminal verification pointed at auth.ts:14."
        }
      ],
      evidenceToSnippetLinks: [
        {
          evidenceKind: "terminal_output",
          filePath: "/repo/auth.ts",
          startLine: 14,
          endLine: 14,
          summary: "Terminal verification pointed at auth.ts:14."
        }
      ],
      selectedVerificationSignals: ["pnpm test failed"],
      localizationSummary: "Localized 1 snippet target: auth.ts:14.",
      refinementContextSummary: "Keep auth.ts:14 in scope.",
      traceIds: ["verify-1"]
    },
    refinementInputSummary: "Selected targeted failure evidence.",
    implicatedFiles: ["/repo/auth.ts"],
    localizedTargets: [
      {
        filePath: "/repo/auth.ts",
        snippet: "return user.name;",
        startLine: 14,
        endLine: 14,
        approximate: false,
        confidence: 0.95,
        summary: "Terminal verification pointed at auth.ts:14.",
        evidenceKinds: ["terminal_output"]
      }
    ],
    selectedSnippets: [
      {
        filePath: "/repo/auth.ts",
        snippet: "return user.name;",
        startLine: 14,
        endLine: 14,
        approximate: false
      }
    ],
    selectedRanges: [
      {
        filePath: "/repo/auth.ts",
        startLine: 14,
        endLine: 14,
        approximate: false,
        reason: "Terminal verification pointed at auth.ts:14."
      }
    ],
    evidenceToSnippetLinks: [
      {
        evidenceKind: "terminal_output",
        filePath: "/repo/auth.ts",
        startLine: 14,
        endLine: 14,
        summary: "Terminal verification pointed at auth.ts:14."
      }
    ],
    selectedVerificationSignals: ["pnpm test failed"],
    localizationSummary: "Localized 1 snippet target: auth.ts:14.",
    refinementContextSummary: "Keep auth.ts:14 in scope."
  };

  const mapped = mapPlanResponseToZed(response);
  assert.equal(mapped.localizationSummary, "Localized 1 snippet target: auth.ts:14.");
  assert.equal(mapped.localizedTargets?.[0]?.startLine, 14);
  assert.equal(mapped.targetedRefinement?.selectedSnippets[0]?.snippet, "return user.name;");
});

test("mapResumeResponseToZed maps multi-file apply results", () => {
  const remediationFile = {
    filePath: "/repo/b.ts",
    conflictKind: "missing_anchor" as const,
    refusalReason: "beforeSnippet anchor was not found in the target file.",
    explanation: "The preview anchor no longer matches the file on disk, so apply was refused safely.",
    suggestedNextStep: "Apply the approved focused re-preview patch for this file.",
    rePreviewAllowed: false,
    evidenceSummary: "anchor matches=0; preview confidence=0.80",
    followUp: {
      filePath: "/repo/b.ts",
      sourcePatch: {
        filePath: "/repo/b.ts",
        beforeSnippet: "x",
        afterSnippet: "y",
        rationale: "Retry B only.",
        confidence: 0.8
      },
      approval: {
        approvalId: "approval-remediation",
        status: "approved" as const,
        allowed: true,
        action: "write_file_remediation" as const,
        summary: "Focused remediation patch approved and ready for a file-scoped apply.",
        source: "patch-remediation-approval-v1" as const
      },
      secondApplyAllowed: true,
      applyOutcome: null,
      verification: {
        filePath: "/repo/b.ts",
        selectedMode: "terminal" as const,
        modesUsed: ["terminal"] as Array<"terminal" | "browser">,
        attempted: true,
        status: "pass" as const,
        summary: "Focused re-verification passed for b.ts.",
        evidenceSummary: "Verification passed.",
        selectedVerificationHints: {
          filePath: "/repo/b.ts",
          fileLanguage: "typescript",
          workspaceScope: "apps/agent-server",
          suggestedModes: ["terminal"] as Array<"terminal" | "browser">,
          uiVerificationPreference: "terminal_preferred" as const,
          likelyTestCommand: null,
          likelyLintCommand: "npm --prefix '/repo/apps/agent-server' run lint",
          likelyTypecheckCommand: "npm --prefix '/repo/apps/agent-server' run typecheck",
          selectedTerminalCommand: "npm --prefix '/repo/apps/agent-server' run typecheck",
          relatedFiles: ["apps/agent-server/src/routes/sessions.ts"],
          confidence: 0.8,
          summary: "Terminal verification is preferred for b.ts.",
          rationale: ["language=typescript", "workspace=apps/agent-server"],
          source: "patch-remediation-verification-hints-v1" as const
        },
        verificationHintSummary: "Terminal verification is preferred for b.ts.",
        selectionReason: "Chose terminal verification because b.ts maps to apps/agent-server and exposes a bounded verification script.",
        resolved: true,
        terminalCommand: "pnpm test -- /repo/b.ts",
        terminalTraceId: "trace-remediation-verify",
        browserUrl: null,
        browserTraceId: null,
        source: "patch-remediation-verification-v1" as const
      },
      resolved: true,
      rationale: "This file has an approved focused patch and can be applied without reopening the original patch set."
    }
  };
  const patchApplyResult = {
    filesAttempted: ["/repo/a.ts", "/repo/b.ts"],
    filesApplied: ["/repo/a.ts"],
    filesSkipped: ["/repo/b.ts"],
    conflicts: [{
      filePath: "/repo/b.ts",
      kind: "missing_anchor" as const,
      reason: "beforeSnippet anchor was not found in the target file."
    }],
    results: [
      {
        filePath: "/repo/a.ts",
        status: "applied" as const,
        matchCount: 1,
        reason: "Patch applied safely.",
        confidence: 0.8
      },
      {
        filePath: "/repo/b.ts",
        status: "conflict" as const,
        matchCount: 0,
        reason: "beforeSnippet anchor was not found in the target file.",
        confidence: 0.8,
        conflictKind: "missing_anchor" as const
      }
    ],
    summary: "Applied 1 of 2 file patches; 1 skipped due to conflicts or low confidence.",
    partial: true,
    traceId: "trace-apply",
    source: "patch-apply-v1" as const
  };

  const resumeResponse: AgentResumeResponse = {
    sessionId: "sess-apply",
    status: "applied",
    applied: true,
    message: patchApplyResult.summary,
    workflowProfile: planResponse.workflowProfile,
    controlModel: planResponse.controlModel,
    patchApplyResult,
    remediation: {
      filesApplied: ["/repo/a.ts"],
      unresolvedFiles: ["/repo/b.ts"],
      summary: "/repo/b.ts still needs attention after safe apply.",
      remediationFiles: [remediationFile],
      rePreviewAvailable: false,
      rePreviewReason: "Focused re-preview already generated for the unresolved files.",
      source: "patch-remediation-v1"
    },
    remediationSummary: "/repo/b.ts still needs attention after safe apply.",
    remediationFiles: [remediationFile],
    rePreviewAvailable: false,
    rePreviewResult: {
      targetFilePaths: ["/repo/b.ts"],
      patchPreview: {
        filePath: "/repo/b.ts",
        beforeSnippet: "x",
        afterSnippet: "y",
        rationale: "Retry B only.",
        confidence: 0.8,
        summary: "Prepared 1 focused file patch.",
        fileCount: 1,
        totalLineDelta: 0,
        filePatches: [{
          filePath: "/repo/b.ts",
          beforeSnippet: "x",
          afterSnippet: "y",
          rationale: "Retry B only.",
          confidence: 0.8
        }]
      },
      summary: "Focused re-preview generated for /repo/b.ts.",
      traceId: "trace-repreview",
      source: "patch-repreview-v1"
    },
    unifiedVerification: planResponse.unifiedVerification,
    verificationResult: null,
    browserVerificationResult: null,
    pendingApprovals: [],
    recentHistory: {
      timeline: [],
      attempts: []
    },
    latestResult: {
      classification: planResponse.classification,
      workflowProfile: planResponse.workflowProfile,
      verificationPolicy: planResponse.verificationPolicy,
      unifiedVerification: planResponse.unifiedVerification,
      promptShape: planResponse.promptShape,
      controlModel: planResponse.controlModel,
      targetedRefinement: null,
      refinementDecision: null,
      escalationDecision: null,
      refinementAttempted: false,
      moreActionBlocked: false,
      plan: planResponse.plan,
      patchPreview: {
        filePath: "/repo/a.ts",
        beforeSnippet: "a",
        afterSnippet: "b",
        rationale: "Update related files.",
        confidence: 0.8,
        summary: "Prepared 2 file patches.",
        fileCount: 2,
        totalLineDelta: 0,
        filePatches: [
          {
            filePath: "/repo/a.ts",
            beforeSnippet: "a",
            afterSnippet: "b",
            rationale: "Update A.",
            confidence: 0.8
          },
          {
            filePath: "/repo/b.ts",
            beforeSnippet: "x",
            afterSnippet: "y",
            rationale: "Update B.",
            confidence: 0.8
          }
        ]
      },
      patchApplyResult,
      remediation: {
        filesApplied: ["/repo/a.ts"],
        unresolvedFiles: ["/repo/b.ts"],
        summary: "/repo/b.ts still needs attention after safe apply.",
        remediationFiles: [remediationFile],
        rePreviewAvailable: false,
        rePreviewReason: "Focused re-preview already generated for the unresolved files.",
        source: "patch-remediation-v1"
      },
      remediationSummary: "/repo/b.ts still needs attention after safe apply.",
      remediationFiles: [remediationFile],
      rePreviewAvailable: false,
      rePreviewResult: {
        targetFilePaths: ["/repo/b.ts"],
        patchPreview: {
          filePath: "/repo/b.ts",
          beforeSnippet: "x",
          afterSnippet: "y",
          rationale: "Retry B only.",
          confidence: 0.8,
          summary: "Prepared 1 focused file patch.",
          fileCount: 1,
          totalLineDelta: 0,
          filePatches: [{
            filePath: "/repo/b.ts",
            beforeSnippet: "x",
            afterSnippet: "y",
            rationale: "Retry B only.",
            confidence: 0.8
          }]
        },
        summary: "Focused re-preview generated for /repo/b.ts.",
        traceId: "trace-repreview",
        source: "patch-repreview-v1"
      },
      verificationResult: null,
      browserVerificationResult: null,
      executionTrace: null,
      contextTrace: null,
      toolGovernorAudit: [],
      recentHistory: {
        timeline: [],
        attempts: []
      }
    }
  };

  const mapped = mapResumeResponseToZed(resumeResponse);
  assert.equal(mapped.patchApplyResult?.partial, true);
  assert.deepEqual(mapped.patchApplyResult?.filesApplied, ["/repo/a.ts"]);
  assert.equal(mapped.remediationSummary, "/repo/b.ts still needs attention after safe apply.");
  assert.equal(mapped.rePreviewResult?.targetFilePaths[0], "/repo/b.ts");
  assert.equal(mapped.remediationFiles?.[0]?.followUp.approval.status, "approved");
  assert.equal(mapped.remediationFiles?.[0]?.followUp.secondApplyAllowed, true);
  assert.equal(mapped.remediationFiles?.[0]?.followUp.verification?.status, "pass");
  assert.equal(mapped.remediationFiles?.[0]?.followUp.verification?.selectedVerificationHints?.workspaceScope, "apps/agent-server");
  assert.equal(mapped.remediationFiles?.[0]?.followUp.verification?.verificationHintSummary, "Terminal verification is preferred for b.ts.");
  assert.equal(mapped.remediationFiles?.[0]?.followUp.resolved, true);
  assert.equal(mapped.latest?.patchPreview?.filePatches?.length, 2);
  assert.equal(mapped.latest?.patchApplyResult?.conflicts[0]?.kind, "missing_anchor");
  assert.equal(mapped.latest?.rePreviewResult?.patchPreview.filePatches?.length, 1);
});
