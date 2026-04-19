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
