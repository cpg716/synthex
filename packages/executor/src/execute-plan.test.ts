import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { TaskPlan } from "@synthex/shared";
import { ToolGovernor } from "@synthex/tool-governor";
import { executePlan } from "./execute-plan.js";

const basePlan: TaskPlan = {
  summary: "Base plan",
  assumptions: ["None"],
  candidateFiles: [],
  steps: ["Review file"],
  risks: ["None"],
  confidence: 0.8
};

test("executePlan uses entry file only for simple task", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "exec-loop-simple-"));
  const entryPath = path.join(tempDir, "entry.ts");
  await fs.writeFile(entryPath, "export const value = 1;\n", "utf8");

  const result = await executePlan({
    traceId: "trace-simple",
    sessionId: "session-simple",
    task: "Fix typo in this file",
    repoPath: tempDir,
    entryFile: entryPath,
    entryFileContents: "export const value = 1;\n",
    plan: basePlan,
    governor: new ToolGovernor()
  });

  assert.deepEqual(result.steps, ["entry_file_only"]);
  assert.equal(result.contextSources.length, 1);
  assert.equal(result.contextSources[0], entryPath);
  assert.equal(result.repoIntelligenceContext.includes("No repo-intelligence candidates.") || result.repoIntelligenceContext.length > 0, true);
  assert.equal(result.executionTrace.traceId, "trace-simple");
  assert.equal(result.executionTrace.toolDecisions.length > 0, true);
  assert.equal(result.executionTrace.controlModelDecisions.some((decision) => decision.stage === "context_pruning"), true);
  assert.ok(result.contextTrace.contextPruning);
  assert.equal(result.contextTrace.refinementDecision, null);
});

test("executePlan uses grep and optionally reads one extra file", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "exec-loop-grep-"));
  const entryPath = path.join(tempDir, "entry.ts");
  const extraPath = path.join(tempDir, "extra.ts");

  await fs.writeFile(entryPath, "export function createPlan() { return 1; }\n", "utf8");
  await fs.writeFile(extraPath, "import { createPlan } from './entry';\ncreatePlan();\n", "utf8");

  const result = await executePlan({
    traceId: "trace-grep",
    sessionId: "session-grep",
    task: "Find usages of `createPlan` across repo and improve context",
    repoPath: tempDir,
    entryFile: entryPath,
    entryFileContents: "export function createPlan() { return 1; }\n",
    plan: basePlan,
    governor: new ToolGovernor()
  });

  assert.equal(result.steps.includes("grep_search"), true);
  assert.equal(result.steps.length <= 2, true);
  assert.equal(result.contextSources.includes(entryPath), true);
  assert.equal(result.additionalFileContext.includes("File:"), true);
  assert.equal(result.languageHintContext.includes("score="), true);
  assert.equal(result.executionTrace.grepUsed, true);
  assert.equal(result.executionTrace.extraFileRead !== null, true);
  assert.ok(result.contextTrace.contextPruning);
  assert.equal(result.contextTrace.contextPruning?.selectedFiles.includes(entryPath), true);
});

test("executePlan records refinement guidance in traces", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "exec-loop-refine-"));
  const entryPath = path.join(tempDir, "entry.ts");
  const repoPath = path.join(tempDir, "repo-helper.ts");
  await fs.writeFile(entryPath, "export const view = 1;\n", "utf8");
  await fs.writeFile(repoPath, "export const helper = view => view;\n", "utf8");

  const result = await executePlan({
    traceId: "trace-refine",
    sessionId: "session-refine",
    task: "Fix UI issue with tighter context",
    repoPath: tempDir,
    entryFile: entryPath,
    entryFileContents: "export const view = 1;\n",
    plan: basePlan,
    governor: new ToolGovernor(),
    controlModel: {
      workflow: "bugfix",
      autonomyHints: {
        previewPreference: "approval_gated",
        preferRepoIntelligence: true,
        preferGrep: false,
        preferVerificationMode: "terminal_first",
        retryBias: "tighten_context",
        stopAfterPreview: false,
        rationale: ["test"],
        summary: "summary"
      },
      refinementDecision: {
        reasonKind: "weak_patch_preview",
        strategy: "retry_with_tighter_context",
        shouldRetry: true,
        shouldAttemptRefinement: true,
        attempted: false,
        maxRefinementPasses: 1,
        contextMode: "tighter",
        toolPreference: "prefer_repo_intel",
        autonomyChange: "verification_escalation",
        moreActionRecommended: true,
        blocked: false,
        rationale: "test rationale",
        nextStep: "retry once",
        summary: "refine once"
      }
    }
  });

  assert.equal(result.executionTrace.controlModelDecisions.some((decision) => decision.stage === "refinement_decision"), true);
  assert.equal(result.contextTrace.refinementDecision?.strategy, "retry_with_tighter_context");
});

test("executePlan carries targeted refinement evidence into traces", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "exec-loop-targeted-"));
  const entryPath = path.join(tempDir, "entry.ts");
  const helperPath = path.join(tempDir, "auth.ts");
  await fs.writeFile(entryPath, "export const login = () => false;\n", "utf8");
  await fs.writeFile(helperPath, "export const validate = () => true;\n", "utf8");

  const result = await executePlan({
    traceId: "trace-targeted",
    sessionId: "session-targeted",
    task: "Fix failing auth test",
    repoPath: tempDir,
    entryFile: entryPath,
    entryFileContents: "export const login = () => false;\n",
    plan: basePlan,
    governor: new ToolGovernor(),
    controlModel: {
      workflow: "bugfix",
      autonomyHints: {
        previewPreference: "approval_gated",
        preferRepoIntelligence: true,
        preferGrep: false,
        preferVerificationMode: "terminal_first",
        retryBias: "tighten_context",
        stopAfterPreview: false,
        rationale: ["test"],
        summary: "summary"
      },
      refinementDecision: {
        reasonKind: "terminal_verification_failed",
        strategy: "retry_with_tighter_context",
        shouldRetry: true,
        shouldAttemptRefinement: true,
        attempted: true,
        maxRefinementPasses: 1,
        contextMode: "tighter",
        toolPreference: "prefer_repo_intel",
        autonomyChange: "verification_escalation",
        moreActionRecommended: true,
        blocked: false,
        rationale: "focus on failing auth path",
        nextStep: "retry once",
        summary: "refine around auth failure"
      },
      targetedRefinement: {
        reasonKind: "terminal_verification_failed",
        refinementInputSummary: "Selected targeted auth failure evidence.",
        selectedEvidence: [
          {
            kind: "terminal_output",
            source: "verification",
            summary: "Assertion failed in auth.ts:14",
            traceIds: ["verify-auth"],
            filePaths: [helperPath]
          }
        ],
        implicatedFiles: [helperPath],
        localizedTargets: [
          {
            filePath: helperPath,
            snippet: "export const validate = () => true;",
            startLine: 1,
            endLine: 1,
            approximate: false,
            confidence: 0.9,
            summary: "Terminal verification pointed at auth.ts:1.",
            evidenceKinds: ["terminal_output"]
          }
        ],
        selectedSnippets: [
          {
            filePath: helperPath,
            snippet: "export const validate = () => true;",
            startLine: 1,
            endLine: 1,
            approximate: false
          }
        ],
        selectedRanges: [
          {
            filePath: helperPath,
            startLine: 1,
            endLine: 1,
            approximate: false,
            reason: "Terminal verification pointed at auth.ts:1."
          }
        ],
        evidenceToSnippetLinks: [
          {
            evidenceKind: "terminal_output",
            filePath: helperPath,
            startLine: 1,
            endLine: 1,
            summary: "Terminal verification pointed at auth.ts:1."
          }
        ],
        selectedVerificationSignals: ["pnpm test failed in auth suite"],
        localizationSummary: "Localized 1 snippet target: auth.ts:1.",
        refinementContextSummary: "Keep auth.ts in scope and center the retry on the auth assertion failure.",
        traceIds: ["verify-auth"]
      }
    }
  });

  assert.equal(result.executionTrace.controlModelDecisions.some((decision) => decision.stage === "targeted_refinement"), true);
  assert.equal(result.executionTrace.controlModelDecisions.some((decision) => decision.stage === "precision_localization"), true);
  assert.equal(result.executionTrace.targetedRefinement?.implicatedFiles.includes(helperPath), true);
  assert.equal(result.executionTrace.targetedRefinement?.selectedSnippets[0]?.startLine, 1);
  assert.equal(result.contextTrace.targetedRefinement?.selectedEvidence[0]?.summary.includes("auth.ts"), true);
});
