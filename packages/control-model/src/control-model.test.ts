import assert from "node:assert/strict";
import test from "node:test";
import { buildAutonomyHints } from "./autonomy-hints.js";
import { buildTargetedRefinementInput } from "./targeted-refinement.js";
import { decidePatchEscalation } from "./patch-escalation.js";
import { pruneContext } from "./context-pruner.js";
import { buildPromptShape } from "./prompt-builder.js";
import { recommendRefinement } from "./refinement-model.js";
import { chooseRetryStrategy } from "./retry-strategy.js";
import { classifyTask } from "./task-classifier.js";

test("classifyTask integrates richer workflow heuristics", () => {
  const classified = classifyTask({
    task: "Review failing test behavior in the frontend browser flow",
    entryFile: "/repo/src/App.tsx",
    hasBrowserVerification: true
  });
  assert.equal(classified.workflow, "review");
  assert.equal(classified.confidence > 0.7, true);
});

test("buildAutonomyHints returns bounded workflow-aware guidance", () => {
  const hints = buildAutonomyHints({
    task: "Fix browser layout regression",
    workflow: "bugfix",
    hasVerificationCommand: true,
    hasBrowserVerification: true
  });
  assert.equal(hints.previewPreference, "approval_gated");
  assert.equal(hints.preferVerificationMode, "combined");
  assert.equal(hints.preferRepoIntelligence, true);
});

test("pruneContext keeps bounded context with source preference", () => {
  const result = pruneContext({
    workflow: "bugfix",
    preferRepoIntelligence: true,
    preferGrep: true,
    fileCandidates: [
      { path: "/repo/src/entry.ts", source: "entry" },
      { path: "/repo/src/related.ts", source: "repo", score: 3 },
      { path: "/repo/src/usage.ts", source: "grep", score: 2 },
      { path: "/repo/src/noise.ts", source: "language", score: 1 }
    ],
    summaryCandidates: [
      { text: "repo summary", source: "repo", priority: 5 },
      { text: "grep summary", source: "grep", priority: 4 },
      { text: "language summary", source: "language", priority: 3 },
      { text: "file summary", source: "file", priority: 2 }
    ]
  });
  assert.deepEqual(result.selectedFiles, [
    "/repo/src/entry.ts",
    "/repo/src/related.ts",
    "/repo/src/usage.ts"
  ]);
  assert.equal(result.selectedSummaries.length <= result.maxSummaries, true);
  assert.equal(result.summary.includes("Context pruning kept"), true);
});

test("chooseRetryStrategy distinguishes verification failure from preview-only stop", () => {
  const failedVerification = chooseRetryStrategy({
    workflow: "bugfix",
    reasonKind: "failed_verification"
  });
  assert.equal(failedVerification.shouldRetry, true);
  assert.equal(failedVerification.strategy, "tighten_context");

  const previewStop = chooseRetryStrategy({
    workflow: "investigation",
    reasonKind: "preview_only_stop"
  });
  assert.equal(previewStop.shouldRetry, false);
  assert.equal(previewStop.strategy, "stop");
});

test("recommendRefinement chooses one bounded refinement pass for weak previews", () => {
  const refinement = recommendRefinement({
    workflow: "bugfix",
    reasonKind: "weak_patch_preview"
  });
  assert.equal(refinement.shouldAttemptRefinement, true);
  assert.equal(refinement.contextMode, "tighter");
  assert.equal(refinement.toolPreference, "prefer_repo_intel");
});

test("decidePatchEscalation requires stronger evidence for weak previews", () => {
  const escalation = decidePatchEscalation({
    workflow: "bugfix",
    applyMode: "approval_gated",
    patchConfidence: 0.2
  });
  assert.equal(escalation.decision, "require_stronger_evidence");
  assert.equal(escalation.allowsApplyAfterApproval, false);
});

test("buildTargetedRefinementInput prioritizes terminal failure evidence", () => {
  const targeted = buildTargetedRefinementInput({
    workflow: "bugfix",
    reasonKind: "terminal_verification_failed",
    verificationResult: {
      command: "pnpm test",
      cwd: "/repo",
      stdout: "",
      stderr: "TypeError: broken assertion in src/auth.ts:42",
      exitCode: 1,
      timedOut: false,
      success: false,
      summary: "Tests failed.",
      trace: {
        traceId: "verify-1",
        action: "run_verification_command",
        outputTruncated: false,
        durationMs: 100
      }
    },
    unifiedVerification: {
      overallStatus: "fail",
      verificationDecision: "failed",
      policyDecision: {
        workflow: "bugfix",
        terminal: "required",
        browser: "optional",
        applyMode: "approval_gated",
        autonomyLevel: "balanced",
        reasons: []
      },
      terminal: {
        ran: true,
        requirement: "required",
        status: "fail",
        summary: "pnpm test failed.",
        traceId: "verify-1",
        source: "terminal"
      },
      browser: null,
      reasons: ["terminal failed"],
      summary: "Verification failed.",
      traceIds: ["verify-1"],
      sourceReferences: ["terminal"],
      source: "verification-policy-v1"
    },
    executionTrace: {
      traceId: "trace-1",
      stepsAttempted: ["read_file"],
      repoIntelligenceQuery: "auth",
      grepUsed: false,
      grepQuery: null,
      extraFileRead: "/repo/src/auth.ts",
      selectedContextSources: ["/repo/src/index.ts", "/repo/src/auth.ts"],
      toolDecisions: [],
      controlModelDecisions: [],
      targetedRefinement: null
    },
    contextTrace: {
      contextSources: ["/repo/src/index.ts", "/repo/src/auth.ts"],
      repoIntelligenceContext: "/repo/src/auth.ts [ts] symbols=2 imports=1",
      languageHintContext: "/repo/src/auth.ts score=9 reasons=entry-reference",
      grepContext: "No grep_search results.",
      additionalFileContext: "",
      contextPruning: {
        maxFiles: 3,
        maxSummaries: 4,
        selectedFiles: ["/repo/src/index.ts", "/repo/src/auth.ts"],
        selectedSummaries: ["auth summary"],
        droppedItems: [],
        preferredSources: ["entry", "repo"],
        rationale: "test",
        summary: "Context pruning kept auth.ts."
      },
      refinementDecision: null,
      escalationDecision: null,
      targetedRefinement: null
    },
    patchPreview: {
      filePath: "/repo/src/index.ts",
      beforeSnippet: "before",
      afterSnippet: "after",
      rationale: "touch auth flow",
      confidence: 0.8
    }
  });

  assert.ok(targeted);
  assert.equal(targeted?.selectedEvidence.some((item) => item.kind === "terminal_command"), true);
  assert.equal(targeted?.selectedEvidence.some((item) => item.kind === "terminal_output"), true);
  assert.equal(targeted?.implicatedFiles.includes("/repo/src/auth.ts"), true);
});

test("buildTargetedRefinementInput prioritizes browser evidence and stays bounded", () => {
  const targeted = buildTargetedRefinementInput({
    workflow: "bugfix",
    reasonKind: "browser_verification_failed",
    browserVerificationResult: {
      url: "http://localhost:3000",
      finalUrl: "http://localhost:3000/login",
      status: 500,
      success: false,
      title: "Broken App",
      pageStateSummary: "Login page rendered an error banner instead of the dashboard.",
      pageState: {
        headings: ["Error"],
        links: [],
        textSnippet: "server exploded"
      },
      error: "Expected dashboard, found error banner",
      trace: {
        traceId: "browser-1",
        action: "run_browser_verification",
        outputTruncated: false,
        durationMs: 120
      }
    },
    executionTrace: {
      traceId: "trace-browser",
      stepsAttempted: ["read_file"],
      repoIntelligenceQuery: null,
      grepUsed: false,
      grepQuery: null,
      extraFileRead: "/repo/src/Login.tsx",
      selectedContextSources: ["/repo/src/App.tsx", "/repo/src/Login.tsx", "/repo/src/styles.css", "/repo/src/router.ts"],
      toolDecisions: [],
      controlModelDecisions: [],
      targetedRefinement: null
    },
    contextTrace: {
      contextSources: ["/repo/src/App.tsx", "/repo/src/Login.tsx"],
      repoIntelligenceContext: "/repo/src/Login.tsx [tsx] symbols=4 imports=3",
      languageHintContext: "/repo/src/Login.tsx score=8 reasons=jsx-ui",
      grepContext: "",
      additionalFileContext: "",
      contextPruning: null,
      refinementDecision: null,
      escalationDecision: null,
      targetedRefinement: null
    },
    recentTimeline: [
      {
        type: "browser_verification_run",
        summary: "Browser verification failed for /login.",
        traceIds: ["browser-1"]
      }
    ]
  });

  assert.ok(targeted);
  assert.equal(targeted?.selectedEvidence.some((item) => item.kind === "browser_verification"), true);
  assert.equal((targeted?.selectedEvidence.length ?? 0) <= 6, true);
  assert.equal((targeted?.implicatedFiles.length ?? 0) <= 4, true);
});

test("buildTargetedRefinementInput keeps partial verification compact", () => {
  const targeted = buildTargetedRefinementInput({
    workflow: "feature",
    reasonKind: "partial_verification",
    unifiedVerification: {
      overallStatus: "partial",
      verificationDecision: "incomplete",
      policyDecision: {
        workflow: "feature",
        terminal: "required",
        browser: "required",
        applyMode: "approval_gated",
        autonomyLevel: "balanced",
        reasons: []
      },
      terminal: {
        ran: true,
        requirement: "required",
        status: "pass",
        summary: "pnpm test passed.",
        traceId: "verify-ok",
        source: "terminal"
      },
      browser: {
        ran: false,
        requirement: "required",
        status: "not_run",
        summary: "Browser verification was not run.",
        traceId: null,
        source: "browser"
      },
      reasons: ["missing browser verification"],
      summary: "Verification incomplete.",
      traceIds: ["verify-ok"],
      sourceReferences: ["terminal", "browser"],
      source: "verification-policy-v1"
    },
    recentAttempts: [
      {
        outcome: "Patch applied; verification partial.",
        status: "applied",
        escalationSummary: "Require stronger verification evidence before apply.",
        traceIds: ["verify-ok"]
      }
    ]
  });

  assert.ok(targeted);
  assert.equal((targeted?.selectedVerificationSignals.length ?? 0) <= 4, true);
  assert.equal(targeted?.refinementInputSummary.includes("partial verification"), true);
});

test("buildPromptShape carries workflow-aware constraints and likely targets", () => {
  const promptShape = buildPromptShape({
    task: "Refactor this module",
    workflow: "refactor",
    entryFile: "/repo/src/module.ts",
    preferRepoIntelligence: true,
    preferGrep: false
  });
  assert.equal(promptShape.likelyTargets[0], "/repo/src/module.ts");
  assert.equal(promptShape.suggestedTools.includes("repo_intelligence"), true);
  assert.equal(promptShape.constraints.some((constraint) => constraint.includes("Preserve behavior")), true);
});
