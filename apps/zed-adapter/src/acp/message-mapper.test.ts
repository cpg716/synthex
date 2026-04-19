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
  assert.deepEqual(mapped.recentHistory.timeline, []);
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
  assert.deepEqual(mapped.recentHistory.attempts, []);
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
