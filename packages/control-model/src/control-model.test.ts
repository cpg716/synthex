import assert from "node:assert/strict";
import test from "node:test";
import { buildAutonomyHints } from "./autonomy-hints.js";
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
