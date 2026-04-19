import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { PatchPreview, TaskPlan } from "@local-cursor/shared";
import {
  createOrContinueSession,
  decideApproval,
  getLatestSessionResultSnapshot,
  initializeSessionStore,
  listPendingApprovals,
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
    promptShape: {},
    plan,
    patchPreview: patch(entryFile, "const x = 1;\n", "const x = 2;\n"),
    executionTrace: {
      traceId: "trace-a",
      stepsAttempted: ["entry_file_only"],
      repoIntelligenceQuery: null,
      grepUsed: false,
      grepQuery: null,
      extraFileRead: null,
      selectedContextSources: [entryFile],
      toolDecisions: []
    },
    contextTrace: {
      contextSources: [entryFile],
      repoIntelligenceContext: "",
      languageHintContext: "",
      grepContext: "",
      additionalFileContext: ""
    },
    toolGovernorAudit: []
  });

  assert.ok(recorded.createdApproval);
  const pending = listPendingApprovals(session.id);
  assert.equal(pending.length, 1);

  decideApproval(session.id, pending[0]!.id, "approve");
  const resumed = await resumeSession(session.id, {
    verificationCommand: `${process.execPath} -e "console.log('session-verify-ok')"`
  });
  assert.equal(resumed.applied, true);
  assert.equal(resumed.verificationResult?.success, true);
  assert.equal(resumed.verificationResult?.stdout.includes("session-verify-ok"), true);

  const updated = await fs.readFile(entryFile, "utf8");
  assert.equal(updated.includes("const x = 2;"), true);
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
    promptShape: {},
    plan,
    patchPreview: patch(entryFile, "const y = 1;\n", "const y = 2;\n"),
    executionTrace: {
      traceId: "trace-b",
      stepsAttempted: ["entry_file_only"],
      repoIntelligenceQuery: null,
      grepUsed: false,
      grepQuery: null,
      extraFileRead: null,
      selectedContextSources: [entryFile],
      toolDecisions: []
    },
    contextTrace: {
      contextSources: [entryFile],
      repoIntelligenceContext: "",
      languageHintContext: "",
      grepContext: "",
      additionalFileContext: ""
    },
    toolGovernorAudit: []
  });

  const pending = listPendingApprovals(session.id);
  decideApproval(session.id, pending[0]!.id, "deny");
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
    promptShape: {},
    plan,
    patchPreview: patch(entryFile, "const b = 1;\n", "const b = 2;\n"),
    executionTrace: {
      traceId: "trace-browser",
      stepsAttempted: ["entry_file_only"],
      repoIntelligenceQuery: null,
      grepUsed: false,
      grepQuery: null,
      extraFileRead: null,
      selectedContextSources: [entryFile],
      toolDecisions: []
    },
    contextTrace: {
      contextSources: [entryFile],
      repoIntelligenceContext: "",
      languageHintContext: "",
      grepContext: "",
      additionalFileContext: ""
    },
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
    decideApproval(session.id, pending[0]!.id, "approve");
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
    promptShape: {},
    plan,
    patchPreview: patch(entryFile, "const s = 1;\n", "const s = 2;\n"),
    executionTrace: {
      traceId: "trace-store-cycle",
      stepsAttempted: ["entry_file_only"],
      repoIntelligenceQuery: null,
      grepUsed: false,
      grepQuery: null,
      extraFileRead: null,
      selectedContextSources: [entryFile],
      toolDecisions: []
    },
    contextTrace: {
      contextSources: [entryFile],
      repoIntelligenceContext: "",
      languageHintContext: "",
      grepContext: "",
      additionalFileContext: ""
    },
    toolGovernorAudit: []
  });

  resetSessionStoreForTests();
  initializeSessionStore({ storagePath: storePath });

  const recovered = getLatestSessionResultSnapshot(session.id);
  assert.ok(recovered);
  assert.equal(recovered?.latestResult?.plan.summary, "summary");
  assert.equal(recovered?.pendingApprovals.length, 1);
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
    workflowProfileOverride: "investigation",
    promptShape: {},
    plan,
    patchPreview: patch(entryFile, "const v = 1;\n", "const v = 2;\n"),
    executionTrace: {
      traceId: "trace-preview-only",
      stepsAttempted: ["entry_file_only"],
      repoIntelligenceQuery: null,
      grepUsed: false,
      grepQuery: null,
      extraFileRead: null,
      selectedContextSources: [entryFile],
      toolDecisions: []
    },
    contextTrace: {
      contextSources: [entryFile],
      repoIntelligenceContext: "",
      languageHintContext: "",
      grepContext: "",
      additionalFileContext: ""
    },
    toolGovernorAudit: []
  });

  assert.equal(recorded.createdApproval, null);
  assert.equal(listPendingApprovals(session.id).length, 0);
  assert.equal(recorded.session.latestResult?.workflowProfile.name, "investigation");
  assert.equal(recorded.session.latestResult?.unifiedVerification.overallStatus, "not_run");
});
