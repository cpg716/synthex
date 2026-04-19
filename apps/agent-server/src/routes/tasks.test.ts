import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../app.js";

test("tasks plan response includes execution/context traces and governor audit", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-route-"));
  const entryFile = path.join(tempDir, "entry.ts");
  await fs.writeFile(entryFile, "export function createPlan() { return 1; }\n", "utf8");

  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary: "Plan summary",
                  assumptions: ["a"],
                  candidateFiles: [entryFile],
                  steps: ["step"],
                  risks: ["risk"],
                  confidence: 0.7
                })
              }
            }
          ]
        })
      } as Response;
    }

    return {
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: "Prepared 2 file patches.",
                confidence: 0.8,
                filePatches: [
                  {
                    filePath: entryFile,
                    beforeSnippet: "before",
                    afterSnippet: "after",
                    rationale: "rationale",
                    confidence: 0.8
                  },
                  {
                    filePath: path.join(tempDir, "helper.ts"),
                    beforeSnippet: "helper-before",
                    afterSnippet: "helper-after",
                    rationale: "helper rationale",
                    confidence: 0.7
                  }
                ]
              })
            }
          }
        ]
      })
    } as Response;
  }) as typeof fetch;

  const app = await createApp();
  try {
    const response = await app.inject({
      method: "POST",
      url: "/tasks/plan",
      payload: {
        repoPath: tempDir,
        task: "Find related files for `createPlan`",
        entryFile
      }
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as Record<string, unknown>;
    assert.ok(body.executionTrace);
    assert.ok(body.contextTrace);
    assert.ok(Array.isArray(body.toolGovernorAudit));
    assert.ok(body.workflowProfile);
    assert.ok(body.unifiedVerification);
    assert.ok(body.controlModel);
    assert.equal((body.controlModel as any).autonomyHints.summary.length > 0, true);
    assert.equal(Array.isArray((body.executionTrace as any).controlModelDecisions), true);
    assert.ok((body.contextTrace as any).contextPruning);
    assert.equal((body.unifiedVerification as { overallStatus?: string }).overallStatus === "not_run", true);
    assert.equal(body.refinementInputSummary, null);
    assert.deepEqual(body.localizedTargets, []);
    assert.equal((body.patchPreview as any)?.filePatches?.length, 2);
    assert.equal((body.patchPreview as any)?.summary, "Prepared 2 file patches.");
  } finally {
    globalThis.fetch = originalFetch;
    await app.close();
  }
});

test("tasks plan respects workflow profile override and preview-first investigation mode", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-route-profile-"));
  const entryFile = path.join(tempDir, "entry.ts");
  await fs.writeFile(entryFile, "export const ui = true;\n", "utf8");

  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary: "Plan summary",
                  assumptions: ["a"],
                  candidateFiles: [entryFile],
                  steps: ["step"],
                  risks: ["risk"],
                  confidence: 0.7
                })
              }
            }
          ]
        })
      } as Response;
    }

    return {
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                filePath: entryFile,
                beforeSnippet: "before",
                afterSnippet: "after",
                rationale: "rationale",
                confidence: 0.8
              })
            }
          }
        ]
      })
    } as Response;
  }) as typeof fetch;

  const app = await createApp();
  try {
    const response = await app.inject({
      method: "POST",
      url: "/tasks/plan",
      payload: {
        repoPath: tempDir,
        task: "Investigate UI behavior",
        workflowProfile: "investigation",
        entryFile
      }
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as Record<string, any>;
    assert.equal(body.workflowProfile?.name, "investigation");
    assert.equal(body.workflowProfile?.applyMode, "preview_only");
    assert.equal(body.pendingApproval, null);
    assert.equal(body.unifiedVerification?.overallStatus, "not_run");
    assert.equal(body.controlModel?.retryStrategy?.strategy, "stop");
  } finally {
    globalThis.fetch = originalFetch;
    await app.close();
  }
});

test("tasks plan performs one bounded refinement pass for weak previews", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-route-refine-"));
  const entryFile = path.join(tempDir, "entry.ts");
  await fs.writeFile(entryFile, "export const value = 1;\n", "utf8");

  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary: "Plan summary",
                  assumptions: ["a"],
                  candidateFiles: [entryFile],
                  steps: ["step"],
                  risks: ["risk"],
                  confidence: 0.7
                })
              }
            }
          ]
        })
      } as Response;
    }

    if (callCount === 2) {
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: "not valid json"
              }
            }
          ]
        })
      } as Response;
    }

    return {
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                filePath: entryFile,
                beforeSnippet: "export const value = 1;\n",
                afterSnippet: "export const value = 1;\n",
                rationale: "still weak",
                confidence: 0.4
              })
            }
          }
        ]
      })
    } as Response;
  }) as typeof fetch;

  const app = await createApp();
  try {
    const response = await app.inject({
      method: "POST",
      url: "/tasks/plan",
      payload: {
        repoPath: tempDir,
        task: "Fix this weak patch path",
        workflowProfile: "bugfix",
        entryFile
      }
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as Record<string, any>;
    assert.equal(body.refinementAttempted, true);
    assert.equal(body.controlModel?.refinementDecision?.attempted, true);
    assert.equal(body.controlModel?.escalationDecision?.decision, "require_stronger_evidence");
    assert.equal(body.pendingApproval, null);
    assert.equal(body.moreActionBlocked, false);
    assert.equal(Array.isArray(body.executionTrace?.controlModelDecisions), true);
    assert.equal(body.executionTrace?.controlModelDecisions?.some((decision: any) => decision.stage === "refinement_decision"), true);
    assert.equal(body.executionTrace?.controlModelDecisions?.some((decision: any) => decision.stage === "targeted_refinement"), true);
    assert.equal(typeof body.refinementInputSummary, "string");
    assert.equal(Array.isArray(body.selectedEvidence), true);
    assert.equal(body.selectedEvidence.length > 0, true);
    assert.equal(Array.isArray(body.implicatedFiles), true);
    assert.equal(Array.isArray(body.localizedTargets), true);
    assert.equal(body.localizedTargets.length > 0, true);
    assert.equal(typeof body.localizationSummary, "string");
    assert.equal(Array.isArray(body.selectedSnippets), true);
    assert.equal(callCount, 3);
  } finally {
    globalThis.fetch = originalFetch;
    await app.close();
  }
});
