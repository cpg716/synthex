import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { ControlModelDecisionSummary, FilePatchPreviewEntry, PatchPreview, TaskPlan } from "@synthex/shared";
import {
  applyRemediationFile,
  createOrContinueSession,
  decideApproval,
  getSessionAttempts,
  getSessionHistory,
  getLatestSessionResultSnapshot,
  getSessionTimeline,
  initializeSessionStore,
  listPendingApprovals,
  requestRemediationApproval,
  recordRePreviewResult,
  recordPlanResult,
  resetSessionStoreForTests,
  resumeSession
} from "./session-service.js";

const plan: TaskPlan = {
  summary: "summary",
  assumptions: ["a"],
  candidateFiles: [],
  steps: ["step"],
  risks: ["risk"],
  confidence: 0.7
};

const classification = {
  workflow: "bugfix" as const,
  confidence: 0.8,
  rationale: "test"
};

function patch(filePath: string, beforeSnippet: string, afterSnippet: string): PatchPreview {
  return {
    filePath,
    beforeSnippet,
    afterSnippet,
    rationale: "rationale",
    confidence: 0.8,
    diffMetadata: {
      beforeLength: beforeSnippet.length,
      afterLength: afterSnippet.length,
      beforeLines: beforeSnippet.split("\n").length,
      afterLines: afterSnippet.split("\n").length,
      lineDelta: afterSnippet.split("\n").length - beforeSnippet.split("\n").length
    }
  };
}

function multiPatch(entries: FilePatchPreviewEntry[], summary = `Prepared ${entries.length} file patches.`): PatchPreview {
  const first = entries[0]!;
  return {
    ...first,
    summary,
    fileCount: entries.length,
    totalLineDelta: entries.reduce((total, entry) => total + (entry.diffMetadata?.lineDelta ?? 0), 0),
    filePatches: entries
  };
}

function controlModelSummary(selectedWorkflow: "bugfix" | "investigation" = "bugfix"): ControlModelDecisionSummary {
  return {
    selectedWorkflow,
    classification: {
      workflow: selectedWorkflow,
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
      previewPreference: selectedWorkflow === "investigation" ? "preview_first" : "approval_gated",
      preferRepoIntelligence: true,
      preferGrep: selectedWorkflow !== "investigation",
      preferVerificationMode: "terminal_first",
      retryBias: selectedWorkflow === "investigation" ? "stop" : "tighten_context",
      stopAfterPreview: selectedWorkflow === "investigation",
      rationale: ["test"],
      summary: "autonomy summary"
    },
    retryStrategy: null,
    refinementDecision: null,
    escalationDecision: null,
    targetedRefinement: null
  };
}

function executionTrace(entryFile: string, traceId: string) {
  return {
    traceId,
    stepsAttempted: ["entry_file_only"],
    repoIntelligenceQuery: null,
    grepUsed: false,
    grepQuery: null,
    extraFileRead: null,
    selectedContextSources: [entryFile],
    toolDecisions: [],
    controlModelDecisions: [],
    targetedRefinement: null
  };
}

function contextTrace(entryFile: string) {
  return {
    contextSources: [entryFile],
    repoIntelligenceContext: "",
    languageHintContext: "",
    grepContext: "",
    additionalFileContext: "",
    contextPruning: null,
    refinementDecision: null,
    escalationDecision: null,
    targetedRefinement: null
  };
}

test("session transitions: pending -> approved -> applied", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-apply-"));
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const x = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });

  const recorded = recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: patch(entryFile, "const x = 1;\n", "const x = 2;\n"),
    executionTrace: executionTrace(entryFile, "trace-a"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  assert.ok(recorded.createdApproval);
  const pending = listPendingApprovals(session.id);
  assert.equal(pending.length, 1);

  await decideApproval(session.id, pending[0]!.id, "approve");
  const resumed = await resumeSession(session.id, {
    verificationCommand: `${process.execPath} -e "console.log('session-verify-ok')"`
  });
  assert.equal(resumed.applied, true);
  assert.equal(resumed.verificationResult?.success, true);
  assert.equal(resumed.verificationResult?.stdout.includes("session-verify-ok"), true);

  const updated = await fs.readFile(entryFile, "utf8");
  assert.equal(updated.includes("const x = 2;"), true);
  const timeline = getSessionTimeline(session.id);
  assert.equal(timeline.some((event) => event.type === "patch_applied"), true);
  assert.equal(timeline.some((event) => event.type === "verification_result_aggregated"), true);
  const attempts = getSessionAttempts(session.id);
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0]?.status, "applied");
});

test("multi-file apply safely updates more than one file", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-multi-apply-"));
  const entryFile = path.join(repoPath, "entry.ts");
  const helperFile = path.join(repoPath, "helper.ts");
  await fs.writeFile(entryFile, "const x = 1;\n", "utf8");
  await fs.writeFile(helperFile, "export const helper = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: multiPatch([
      {
        filePath: entryFile,
        beforeSnippet: "const x = 1;\n",
        afterSnippet: "const x = 2;\n",
        rationale: "Update entry value.",
        confidence: 0.8
      },
      {
        filePath: helperFile,
        beforeSnippet: "export const helper = 1;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Keep helper in sync.",
        confidence: 0.8
      }
    ]),
    executionTrace: executionTrace(entryFile, "trace-multi"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  const pending = listPendingApprovals(session.id);
  assert.equal(pending[0]?.patchFileCount, 2);
  assert.deepEqual(pending[0]?.targetFilePaths, [entryFile, helperFile]);
  await decideApproval(session.id, pending[0]!.id, "approve");
  const resumed = await resumeSession(session.id, {
    verificationCommand: `${process.execPath} -e "console.log('multi-verify-ok')"`
  });

  assert.equal(resumed.applied, true);
  const latest = getLatestSessionResultSnapshot(session.id)?.latestResult;
  assert.deepEqual(latest?.patchApplyResult?.filesApplied, [entryFile, helperFile]);
  assert.equal(latest?.patchApplyResult?.partial, false);
  assert.equal((await fs.readFile(entryFile, "utf8")).includes("const x = 2;"), true);
  assert.equal((await fs.readFile(helperFile, "utf8")).includes("helper = 2"), true);
});

test("multi-file apply records partial conflict without corrupting unaffected files", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-multi-conflict-"));
  const entryFile = path.join(repoPath, "entry.ts");
  const helperFile = path.join(repoPath, "helper.ts");
  await fs.writeFile(entryFile, "const x = 1;\n", "utf8");
  await fs.writeFile(helperFile, "export const helper = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: multiPatch([
      {
        filePath: entryFile,
        beforeSnippet: "const x = 1;\n",
        afterSnippet: "const x = 2;\n",
        rationale: "Update entry value.",
        confidence: 0.8
      },
      {
        filePath: helperFile,
        beforeSnippet: "export const helper = 1;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Keep helper in sync.",
        confidence: 0.8
      }
    ]),
    executionTrace: executionTrace(entryFile, "trace-multi-conflict"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  await fs.writeFile(helperFile, "export const helper = 9;\n", "utf8");
  const pending = listPendingApprovals(session.id);
  await decideApproval(session.id, pending[0]!.id, "approve");
  const resumed = await resumeSession(session.id);

  assert.equal(resumed.applied, true);
  const latest = getLatestSessionResultSnapshot(session.id)?.latestResult;
  assert.equal(latest?.patchApplyResult?.partial, true);
  assert.deepEqual(latest?.patchApplyResult?.filesApplied, [entryFile]);
  assert.deepEqual(latest?.patchApplyResult?.filesSkipped, [helperFile]);
  assert.equal(latest?.patchApplyResult?.conflicts[0]?.kind, "missing_anchor");
  assert.equal(latest?.remediation?.summary.includes("still needs attention"), true);
  assert.equal(latest?.remediation?.rePreviewAvailable, true);
  assert.equal(latest?.remediation?.remediationFiles[0]?.filePath, helperFile);
  assert.equal(latest?.remediation?.remediationFiles[0]?.suggestedNextStep.includes("re-preview"), true);
  assert.equal((await fs.readFile(entryFile, "utf8")).includes("const x = 2;"), true);
  assert.equal(await fs.readFile(helperFile, "utf8"), "export const helper = 9;\n");
});

test("recordRePreviewResult stores a focused re-preview and closes availability", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-repreview-"));
  const entryFile = path.join(repoPath, "entry.ts");
  const helperFile = path.join(repoPath, "helper.ts");
  await fs.writeFile(entryFile, "const x = 1;\n", "utf8");
  await fs.writeFile(helperFile, "export const helper = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: multiPatch([
      {
        filePath: entryFile,
        beforeSnippet: "const x = 1;\n",
        afterSnippet: "const x = 2;\n",
        rationale: "Update entry value.",
        confidence: 0.8
      },
      {
        filePath: helperFile,
        beforeSnippet: "export const helper = 1;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Keep helper in sync.",
        confidence: 0.8
      }
    ]),
    executionTrace: executionTrace(entryFile, "trace-repreview"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  await fs.writeFile(helperFile, "export const helper = 9;\n", "utf8");
  const pending = listPendingApprovals(session.id);
  await decideApproval(session.id, pending[0]!.id, "approve");
  await resumeSession(session.id);

  const updated = recordRePreviewResult(session.id, {
    rePreviewResult: {
      targetFilePaths: [helperFile],
      patchPreview: multiPatch([{
        filePath: helperFile,
        beforeSnippet: "export const helper = 9;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Retry helper only.",
        confidence: 0.82
      }], "Prepared 1 focused file patch."),
      summary: "Focused re-preview generated for helper.ts.",
      traceId: "trace-repreview-focused",
      source: "patch-repreview-v1"
    }
  });

  const latest = getLatestSessionResultSnapshot(updated.id)?.latestResult;
  assert.equal(latest?.rePreviewResult?.targetFilePaths[0], helperFile);
  assert.equal(latest?.remediation?.rePreviewAvailable, false);
  assert.equal(latest?.remediation?.rePreviewReason?.includes("already generated"), true);
  assert.equal(getSessionTimeline(updated.id).some((event) => event.type === "repreview_generated"), true);
  assert.equal(getSessionAttempts(updated.id).some((attempt) => attempt.trigger === "repreview_unresolved"), true);
});

test("requestRemediationApproval and applyRemediationFile complete a single unresolved file", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-remediation-apply-"));
  const entryFile = path.join(repoPath, "entry.ts");
  const helperFile = path.join(repoPath, "helper.ts");
  await fs.writeFile(entryFile, "const x = 1;\n", "utf8");
  await fs.writeFile(helperFile, "export const helper = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: multiPatch([
      {
        filePath: entryFile,
        beforeSnippet: "const x = 1;\n",
        afterSnippet: "const x = 2;\n",
        rationale: "Update entry value.",
        confidence: 0.8
      },
      {
        filePath: helperFile,
        beforeSnippet: "export const helper = 1;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Keep helper in sync.",
        confidence: 0.8
      }
    ]),
    executionTrace: executionTrace(entryFile, "trace-remediation-complete"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  await fs.writeFile(helperFile, "export const helper = 9;\n", "utf8");
  const initialApproval = listPendingApprovals(session.id)[0]!;
  await decideApproval(session.id, initialApproval.id, "approve");
  await resumeSession(session.id);
  recordRePreviewResult(session.id, {
    rePreviewResult: {
      targetFilePaths: [helperFile],
      patchPreview: multiPatch([{
        filePath: helperFile,
        beforeSnippet: "export const helper = 9;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Retry helper only.",
        confidence: 0.82
      }], "Prepared 1 focused file patch."),
      summary: "Focused re-preview generated for helper.ts.",
      traceId: "trace-remediation-focused",
      source: "patch-repreview-v1"
    }
  });

  const remediationApproval = requestRemediationApproval(session.id, { filePath: helperFile }).approval;
  assert.equal(remediationApproval.action, "write_file_remediation");
  assert.equal(remediationApproval.scope, "remediation_file");
  await decideApproval(session.id, remediationApproval.id, "approve");

  const applied = await applyRemediationFile(session.id, { filePath: helperFile });
  assert.equal(applied.applyOutcome.status, "applied");
  assert.equal((await fs.readFile(entryFile, "utf8")).includes("const x = 2;"), true);
  assert.equal(await fs.readFile(helperFile, "utf8"), "export const helper = 2;\n");

  const latest = getLatestSessionResultSnapshot(session.id)?.latestResult;
  assert.deepEqual(latest?.remediation?.unresolvedFiles, []);
  assert.equal(latest?.remediation?.summary, "All previously unresolved files are now applied.");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.approval.status, "applied");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.applyOutcome?.status, "applied");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.status, "not_available");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.selectedVerificationHints?.suggestedModes.length, 0);
  assert.match(latest?.remediation?.remediationFiles[0]?.followUp.verification?.verificationHintSummary ?? "", /No strong file-scoped verification hint/i);
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.resolved, true);
  assert.equal(getSessionTimeline(session.id).some((event) => event.type === "remediation_apply_started"), true);
  assert.equal(getSessionAttempts(session.id).some((attempt) => attempt.trigger === "remediation_reapproval"), true);
});

test("file-scoped remediation verification can choose a terminal command from workspace hints", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-remediation-verify-hint-terminal-"));
  const workspacePath = path.join(repoPath, "apps", "worker");
  const entryFile = path.join(workspacePath, "src", "entry.ts");
  const helperFile = path.join(workspacePath, "src", "helper.ts");
  await fs.mkdir(path.join(workspacePath, "src"), { recursive: true });
  await fs.mkdir(path.join(workspacePath, "scripts"), { recursive: true });
  await fs.writeFile(path.join(workspacePath, "package.json"), JSON.stringify({
    name: "@demo/worker",
    scripts: {
      typecheck: "node ./scripts/typecheck.js"
    }
  }, null, 2));
  await fs.writeFile(path.join(workspacePath, "scripts", "typecheck.js"), "console.log('hint-typecheck:' + process.cwd());\n", "utf8");
  await fs.writeFile(entryFile, "export const entry = 1;\n", "utf8");
  await fs.writeFile(helperFile, "export const helper = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: multiPatch([
      {
        filePath: entryFile,
        beforeSnippet: "export const entry = 1;\n",
        afterSnippet: "export const entry = 2;\n",
        rationale: "Update entry value.",
        confidence: 0.8
      },
      {
        filePath: helperFile,
        beforeSnippet: "export const helper = 1;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Keep helper in sync.",
        confidence: 0.8
      }
    ]),
    executionTrace: executionTrace(entryFile, "trace-remediation-verify-hint-terminal"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  await fs.writeFile(helperFile, "export const helper = 9;\n", "utf8");
  await decideApproval(session.id, listPendingApprovals(session.id)[0]!.id, "approve");
  await resumeSession(session.id);
  recordRePreviewResult(session.id, {
    rePreviewResult: {
      targetFilePaths: [helperFile],
      patchPreview: multiPatch([{
        filePath: helperFile,
        beforeSnippet: "export const helper = 9;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Retry helper only.",
        confidence: 0.82
      }], "Prepared 1 focused file patch."),
      summary: "Focused re-preview generated for helper.ts.",
      traceId: "trace-remediation-verify-hint-terminal-focused",
      source: "patch-repreview-v1"
    }
  });
  const remediationApproval = requestRemediationApproval(session.id, { filePath: helperFile }).approval;
  await decideApproval(session.id, remediationApproval.id, "approve");

  await applyRemediationFile(session.id, { filePath: helperFile });

  const latest = getLatestSessionResultSnapshot(session.id)?.latestResult;
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.status, "pass");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.selectedMode, "terminal");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.modesUsed[0], "terminal");
  assert.match(latest?.remediation?.remediationFiles[0]?.followUp.verification?.terminalCommand ?? "", /npm --prefix .*apps\/worker.* run typecheck/);
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.selectedVerificationHints?.workspaceScope, "apps/worker");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.selectedVerificationHints?.uiVerificationPreference, "terminal_preferred");
});

test("file-scoped remediation verification passes with a placeholder-based terminal command", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-remediation-verify-pass-"));
  const entryFile = path.join(repoPath, "entry.ts");
  const helperFile = path.join(repoPath, "helper.ts");
  await fs.writeFile(entryFile, "const x = 1;\n", "utf8");
  await fs.writeFile(helperFile, "export const helper = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile,
    verificationCommand: `${process.execPath} -e "const target=process.argv[1]; console.log('focused-pass:' + target)" "{filePath}"`
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: multiPatch([
      {
        filePath: entryFile,
        beforeSnippet: "const x = 1;\n",
        afterSnippet: "const x = 2;\n",
        rationale: "Update entry value.",
        confidence: 0.8
      },
      {
        filePath: helperFile,
        beforeSnippet: "export const helper = 1;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Keep helper in sync.",
        confidence: 0.8
      }
    ]),
    executionTrace: executionTrace(entryFile, "trace-remediation-verify-pass"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  await fs.writeFile(helperFile, "export const helper = 9;\n", "utf8");
  await decideApproval(session.id, listPendingApprovals(session.id)[0]!.id, "approve");
  await resumeSession(session.id);
  recordRePreviewResult(session.id, {
    rePreviewResult: {
      targetFilePaths: [helperFile],
      patchPreview: multiPatch([{
        filePath: helperFile,
        beforeSnippet: "export const helper = 9;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Retry helper only.",
        confidence: 0.82
      }], "Prepared 1 focused file patch."),
      summary: "Focused re-preview generated for helper.ts.",
      traceId: "trace-remediation-verify-pass-focused",
      source: "patch-repreview-v1"
    }
  });
  const remediationApproval = requestRemediationApproval(session.id, { filePath: helperFile }).approval;
  await decideApproval(session.id, remediationApproval.id, "approve");

  await applyRemediationFile(session.id, { filePath: helperFile });

  const latest = getLatestSessionResultSnapshot(session.id)?.latestResult;
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.status, "pass");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.attempted, true);
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.selectedMode, "terminal");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.modesUsed[0], "terminal");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.resolved, true);
  assert.equal(getSessionAttempts(session.id).some((attempt) => attempt.remediationVerificationSummary?.includes("Focused re-verification passed")), true);
});

test("file-scoped remediation verification fails when the focused check fails", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-remediation-verify-fail-"));
  const entryFile = path.join(repoPath, "entry.ts");
  const helperFile = path.join(repoPath, "helper.ts");
  await fs.writeFile(entryFile, "const x = 1;\n", "utf8");
  await fs.writeFile(helperFile, "export const helper = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile,
    verificationCommand: `${process.execPath} -e "console.error('focused-fail'); process.exit(1)" "{filePath}"`
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: multiPatch([
      {
        filePath: entryFile,
        beforeSnippet: "const x = 1;\n",
        afterSnippet: "const x = 2;\n",
        rationale: "Update entry value.",
        confidence: 0.8
      },
      {
        filePath: helperFile,
        beforeSnippet: "export const helper = 1;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Keep helper in sync.",
        confidence: 0.8
      }
    ]),
    executionTrace: executionTrace(entryFile, "trace-remediation-verify-fail"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  await fs.writeFile(helperFile, "export const helper = 9;\n", "utf8");
  await decideApproval(session.id, listPendingApprovals(session.id)[0]!.id, "approve");
  await resumeSession(session.id);
  recordRePreviewResult(session.id, {
    rePreviewResult: {
      targetFilePaths: [helperFile],
      patchPreview: multiPatch([{
        filePath: helperFile,
        beforeSnippet: "export const helper = 9;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Retry helper only.",
        confidence: 0.82
      }], "Prepared 1 focused file patch."),
      summary: "Focused re-preview generated for helper.ts.",
      traceId: "trace-remediation-verify-fail-focused",
      source: "patch-repreview-v1"
    }
  });
  const remediationApproval = requestRemediationApproval(session.id, { filePath: helperFile }).approval;
  await decideApproval(session.id, remediationApproval.id, "approve");

  await applyRemediationFile(session.id, { filePath: helperFile });

  const latest = getLatestSessionResultSnapshot(session.id)?.latestResult;
  assert.equal(latest?.remediation?.unresolvedFiles.includes(helperFile), true);
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.status, "fail");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.resolved, false);
});

test("file-scoped remediation verification can choose browser verification from UI hints", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-remediation-verify-hint-browser-"));
  const entryFile = path.join(repoPath, "entry.ts");
  const helperFile = path.join(repoPath, "client", "src", "components", "helper.tsx");
  await fs.mkdir(path.dirname(helperFile), { recursive: true });
  await fs.writeFile(entryFile, "const x = 1;\n", "utf8");
  await fs.writeFile(helperFile, "import React from 'react';\nexport function Helper() { return <div>ok</div>; }\n", "utf8");

  const server = await import("node:http").then(({ createServer }) => createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<html><head><title>helper ok</title></head><body><h1>helper ready</h1></body></html>");
  }));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const url = typeof address === "object" && address ? `http://127.0.0.1:${address.port}` : "http://127.0.0.1:3000";

  const session = createOrContinueSession({
    repoPath,
    task: "ui task",
    entryFile,
    browserVerification: {
      url
    }
  });

  try {
    recordPlanResult(session.id, {
      classification,
      controlModel: controlModelSummary(),
      promptShape: controlModelSummary().promptShape,
      plan,
      patchPreview: multiPatch([
        {
          filePath: entryFile,
          beforeSnippet: "const x = 1;\n",
          afterSnippet: "const x = 2;\n",
          rationale: "Update entry value.",
          confidence: 0.8
        },
        {
          filePath: helperFile,
          beforeSnippet: "import React from 'react';\nexport function Helper() { return <div>ok</div>; }\n",
          afterSnippet: "import React from 'react';\nexport function Helper() { return <div>better</div>; }\n",
          rationale: "Update helper component.",
          confidence: 0.8
        }
      ]),
      executionTrace: executionTrace(entryFile, "trace-remediation-verify-hint-browser"),
      contextTrace: contextTrace(entryFile),
      toolGovernorAudit: []
    });

    await fs.writeFile(helperFile, "import React from 'react';\nexport function Helper() { return <div>drifted</div>; }\n", "utf8");
    await decideApproval(session.id, listPendingApprovals(session.id)[0]!.id, "approve");
    await resumeSession(session.id);
    recordRePreviewResult(session.id, {
      rePreviewResult: {
        targetFilePaths: [helperFile],
        patchPreview: multiPatch([{
          filePath: helperFile,
          beforeSnippet: "import React from 'react';\nexport function Helper() { return <div>drifted</div>; }\n",
          afterSnippet: "import React from 'react';\nexport function Helper() { return <div>better</div>; }\n",
          rationale: "Retry helper component only.",
          confidence: 0.82
        }], "Prepared 1 focused file patch."),
        summary: "Focused re-preview generated for helper.tsx.",
        traceId: "trace-remediation-verify-hint-browser-focused",
        source: "patch-repreview-v1"
      }
    });
    const remediationApproval = requestRemediationApproval(session.id, { filePath: helperFile }).approval;
    await decideApproval(session.id, remediationApproval.id, "approve");

    await applyRemediationFile(session.id, { filePath: helperFile });

    const latest = getLatestSessionResultSnapshot(session.id)?.latestResult;
    assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.status, "pass");
    assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.selectedMode, "browser");
    assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.modesUsed[0], "browser");
    assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.browserUrl, url);
    assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.selectedVerificationHints?.uiVerificationPreference, "browser_preferred");
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("file-scoped remediation verification can remain partial without widening scope", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-remediation-verify-partial-"));
  const entryFile = path.join(repoPath, "entry.ts");
  const helperFile = path.join(repoPath, "components", "helper.tsx");
  await fs.mkdir(path.dirname(helperFile), { recursive: true });
  await fs.writeFile(entryFile, "const x = 1;\n", "utf8");
  await fs.writeFile(helperFile, "export const helper = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "ui task",
    entryFile,
    verificationCommand: `${process.execPath} -e "console.log('focused-pass')" "{filePath}"`,
    browserVerification: {
      url: "http://localhost:3000"
    }
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: multiPatch([
      {
        filePath: entryFile,
        beforeSnippet: "const x = 1;\n",
        afterSnippet: "const x = 2;\n",
        rationale: "Update entry value.",
        confidence: 0.8
      },
      {
        filePath: helperFile,
        beforeSnippet: "export const helper = 1;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Keep helper in sync.",
        confidence: 0.8
      }
    ]),
    executionTrace: executionTrace(entryFile, "trace-remediation-verify-partial"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  await fs.writeFile(helperFile, "export const helper = 9;\n", "utf8");
  await decideApproval(session.id, listPendingApprovals(session.id)[0]!.id, "approve");
  await resumeSession(session.id);
  recordRePreviewResult(session.id, {
    rePreviewResult: {
      targetFilePaths: [helperFile],
      patchPreview: multiPatch([{
        filePath: helperFile,
        beforeSnippet: "export const helper = 9;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Retry helper only.",
        confidence: 0.82
      }], "Prepared 1 focused file patch."),
      summary: "Focused re-preview generated for helper.tsx.",
      traceId: "trace-remediation-verify-partial-focused",
      source: "patch-repreview-v1"
    }
  });
  const remediationApproval = requestRemediationApproval(session.id, { filePath: helperFile }).approval;
  await decideApproval(session.id, remediationApproval.id, "approve");

  const originalEvaluate = session.governor.evaluateAction.bind(session.governor);
  session.governor.evaluateAction = ((decisionInput: Parameters<typeof originalEvaluate>[0]) => {
    if (decisionInput.action === "inspect_page") {
      return {
        traceId: decisionInput.traceId,
        action: decisionInput.action,
        risk: "moderate",
        result: "requires-approval",
        reason: "Focused browser verification held back in test."
      };
    }
    return originalEvaluate(decisionInput);
  }) as typeof session.governor.evaluateAction;

  try {
    await applyRemediationFile(session.id, { filePath: helperFile });
  } finally {
    session.governor.evaluateAction = originalEvaluate;
  }

  const latest = getLatestSessionResultSnapshot(session.id)?.latestResult;
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.status, "blocked");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.selectedMode, "browser");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.verification?.modesUsed.length, 0);
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.resolved, false);
  const remediationAttempts = getSessionAttempts(session.id).filter((attempt) => attempt.remediationVerificationSummary?.includes("blocked"));
  assert.equal(remediationAttempts.length, 1);
});

test("applyRemediationFile refuses safely when the focused anchor drifts again", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-remediation-refusal-"));
  const entryFile = path.join(repoPath, "entry.ts");
  const helperFile = path.join(repoPath, "helper.ts");
  await fs.writeFile(entryFile, "const x = 1;\n", "utf8");
  await fs.writeFile(helperFile, "export const helper = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: multiPatch([
      {
        filePath: entryFile,
        beforeSnippet: "const x = 1;\n",
        afterSnippet: "const x = 2;\n",
        rationale: "Update entry value.",
        confidence: 0.8
      },
      {
        filePath: helperFile,
        beforeSnippet: "export const helper = 1;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Keep helper in sync.",
        confidence: 0.8
      }
    ]),
    executionTrace: executionTrace(entryFile, "trace-remediation-refusal"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  await fs.writeFile(helperFile, "export const helper = 9;\n", "utf8");
  await decideApproval(session.id, listPendingApprovals(session.id)[0]!.id, "approve");
  await resumeSession(session.id);
  recordRePreviewResult(session.id, {
    rePreviewResult: {
      targetFilePaths: [helperFile],
      patchPreview: multiPatch([{
        filePath: helperFile,
        beforeSnippet: "export const helper = 9;\n",
        afterSnippet: "export const helper = 2;\n",
        rationale: "Retry helper only.",
        confidence: 0.82
      }], "Prepared 1 focused file patch."),
      summary: "Focused re-preview generated for helper.ts.",
      traceId: "trace-remediation-refusal-focused",
      source: "patch-repreview-v1"
    }
  });
  const remediationApproval = requestRemediationApproval(session.id, { filePath: helperFile }).approval;
  await decideApproval(session.id, remediationApproval.id, "approve");
  await fs.writeFile(helperFile, "export const helper = 11;\n", "utf8");

  const applied = await applyRemediationFile(session.id, { filePath: helperFile });
  assert.equal(applied.applyOutcome.status, "conflict");
  assert.equal(applied.applyOutcome.reason.includes("beforeSnippet anchor was not found"), true);
  assert.equal(await fs.readFile(helperFile, "utf8"), "export const helper = 11;\n");

  const latest = getLatestSessionResultSnapshot(session.id)?.latestResult;
  assert.deepEqual(latest?.remediation?.unresolvedFiles, [helperFile]);
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.applyOutcome?.status, "conflict");
  assert.equal(latest?.remediation?.remediationFiles[0]?.followUp.secondApplyAllowed, false);
});

test("multi-file apply refuses ambiguous anchors safely", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-multi-ambiguous-"));
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const value = 1;\nconst value = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: multiPatch([{
      filePath: entryFile,
      beforeSnippet: "const value = 1;\n",
      afterSnippet: "const value = 2;\n",
      rationale: "Update duplicated value.",
      confidence: 0.8
    }]),
    executionTrace: executionTrace(entryFile, "trace-ambiguous"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  const pending = listPendingApprovals(session.id);
  await decideApproval(session.id, pending[0]!.id, "approve");
  const resumed = await resumeSession(session.id);

  assert.equal(resumed.applied, false);
  const latest = getLatestSessionResultSnapshot(session.id)?.latestResult;
  assert.equal(latest?.patchApplyResult?.filesApplied.length, 0);
  assert.equal(latest?.patchApplyResult?.conflicts[0]?.kind, "ambiguous_anchor");
  assert.equal(await fs.readFile(entryFile, "utf8"), "const value = 1;\nconst value = 1;\n");
});

test("denied approval blocks resume apply", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-deny-"));
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const y = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: patch(entryFile, "const y = 1;\n", "const y = 2;\n"),
    executionTrace: executionTrace(entryFile, "trace-b"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  const pending = listPendingApprovals(session.id);
  await decideApproval(session.id, pending[0]!.id, "deny");
  const resumed = await resumeSession(session.id);
  assert.equal(resumed.applied, false);
});

test("approved apply can run bounded browser verification", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-browser-"));
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const b = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: patch(entryFile, "const b = 1;\n", "const b = 2;\n"),
    executionTrace: executionTrace(entryFile, "trace-browser"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    return {
      ok: true,
      status: 200,
      url: "http://localhost:3000/",
      text: async () => "<html><head><title>Dev</title></head><body><h1>Home</h1></body></html>"
    } as Response;
  }) as typeof fetch;

  try {
    const pending = listPendingApprovals(session.id);
    await decideApproval(session.id, pending[0]!.id, "approve");
    const resumed = await resumeSession(session.id, {
      browserVerification: {
        url: "http://localhost:3000"
      }
    });
    assert.equal(resumed.applied, true);
    assert.equal(resumed.browserVerificationResult?.success, true);
    assert.equal(resumed.browserVerificationResult?.title, "Dev");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("failed terminal verification produces targeted refinement evidence", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-terminal-targeted-"));
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const t = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });

  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: patch(entryFile, "const t = 1;\n", "const t = 2;\n"),
    executionTrace: executionTrace(entryFile, "trace-targeted-terminal"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  const pending = listPendingApprovals(session.id);
  await decideApproval(session.id, pending[0]!.id, "approve");
  const resumed = await resumeSession(session.id, {
    verificationCommand: `${process.execPath} -e "console.error('broken in entry.ts'); process.exit(1)"`
  });
  assert.equal(resumed.applied, true);
  assert.equal(resumed.unifiedVerification.overallStatus, "fail");

  const latest = getLatestSessionResultSnapshot(session.id);
  assert.equal(latest?.latestResult?.controlModel.targetedRefinement?.reasonKind, "terminal_verification_failed");
  assert.equal(latest?.latestResult?.controlModel.targetedRefinement?.selectedEvidence.some((item) => item.kind === "terminal_output"), true);
});

test("session store supports persistence write/read cycle", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "session-store-cycle-"));
  const storePath = path.join(root, "sessions.json");
  const repoPath = path.join(root, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const s = 1;\n", "utf8");

  resetSessionStoreForTests();
  initializeSessionStore({ storagePath: storePath });

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });
  recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: patch(entryFile, "const s = 1;\n", "const s = 2;\n"),
    executionTrace: executionTrace(entryFile, "trace-store-cycle"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  resetSessionStoreForTests();
  initializeSessionStore({ storagePath: storePath });

  const recovered = getLatestSessionResultSnapshot(session.id);
  assert.ok(recovered);
  assert.equal(recovered?.latestResult?.plan.summary, "summary");
  assert.equal(recovered?.pendingApprovals.length, 1);
  assert.equal((recovered?.recentHistory.timeline.length ?? 0) > 0, true);
  assert.equal((recovered?.recentHistory.attempts.length ?? 0) > 0, true);
});

test("investigation workflow remains preview-only and does not create pending approval", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-preview-only-"));
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const v = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "Investigate behavior",
    workflowProfile: "investigation",
    entryFile
  });

  const recorded = recordPlanResult(session.id, {
    classification: {
      workflow: "investigation",
      confidence: 0.7,
      rationale: "investigation"
    },
    controlModel: controlModelSummary("investigation"),
    workflowProfileOverride: "investigation",
    promptShape: controlModelSummary("investigation").promptShape,
    plan,
    patchPreview: patch(entryFile, "const v = 1;\n", "const v = 2;\n"),
    executionTrace: executionTrace(entryFile, "trace-preview-only"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  assert.equal(recorded.createdApproval, null);
  assert.equal(listPendingApprovals(session.id).length, 0);
  assert.equal(recorded.session.latestResult?.workflowProfile.name, "investigation");
  assert.equal(recorded.session.latestResult?.unifiedVerification.overallStatus, "not_run");
  assert.equal(recorded.session.latestResult?.recentHistory.attempts[0]?.status, "preview_only");
});

test("session history captures planning and approval lifecycle", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-history-"));
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const h = 1;\n", "utf8");

  const session = createOrContinueSession({
    repoPath,
    task: "task",
    entryFile
  });

  const recorded = recordPlanResult(session.id, {
    classification,
    controlModel: controlModelSummary(),
    promptShape: controlModelSummary().promptShape,
    plan,
    patchPreview: patch(entryFile, "const h = 1;\n", "const h = 2;\n"),
    executionTrace: executionTrace(entryFile, "trace-history"),
    contextTrace: contextTrace(entryFile),
    toolGovernorAudit: []
  });

  assert.ok(recorded.createdApproval);
  const approval = await decideApproval(session.id, recorded.createdApproval!.id, "approve");
  const history = getSessionHistory(session.id);

  assert.ok(history);
  assert.equal(history?.timeline.some((event) => event.type === "task_planned"), true);
  assert.equal(history?.timeline.some((event) => event.type === "patch_preview_generated"), true);
  assert.equal(history?.timeline.some((event) => event.type === "approval_requested"), true);
  assert.equal(history?.timeline.some((event) => event.type === "approval_decided"), true);
  assert.equal(history?.attempts[0]?.attemptNumber, 1);
  assert.equal(history?.attempts[0]?.traceIds.includes(approval.traceId), true);
});

test("partial legacy store recovers without history arrays", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "session-store-legacy-"));
  const storePath = path.join(root, "sessions.json");
  await fs.writeFile(storePath, JSON.stringify({
    version: 1,
    savedAt: new Date().toISOString(),
    sessions: [{
      id: "sess-legacy",
      repoPath: "/tmp/repo",
      task: "legacy",
      status: "active",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      pendingApprovals: [],
      latestResult: null
    }]
  }, null, 2), "utf8");

  resetSessionStoreForTests();
  initializeSessionStore({ storagePath: storePath });
  const history = getSessionHistory("sess-legacy");
  assert.ok(history);
  assert.equal(history?.attempts.length, 0);
  assert.equal(history?.timeline.some((event) => event.type === "recovery_loaded"), true);
});
