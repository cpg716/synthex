import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../app.js";

test("session approval endpoints support approve/deny/list/resume flow", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-routes-"));
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const z = 1;\n", "utf8");

  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({
            summary: "s",
            assumptions: ["a"],
            candidateFiles: [entryFile],
            steps: ["step"],
            risks: ["r"],
            confidence: 0.5
          }) } }]
        })
      } as Response;
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({
          summary: "Prepared 2 file patches.",
          confidence: 0.8,
          filePatches: [
            {
              filePath: entryFile,
              beforeSnippet: "const z = 1;\n",
              afterSnippet: "const z = 3;\n",
              rationale: "Update entry file.",
              confidence: 0.8
            },
            {
              filePath: path.join(repoPath, "helper.ts"),
              beforeSnippet: "export const helper = 1;\n",
              afterSnippet: "export const helper = 3;\n",
              rationale: "Keep helper in sync.",
              confidence: 0.8
            }
          ]
        }) } }]
      })
    } as Response;
  }) as typeof fetch;

  const app = await createApp();
  try {
    await fs.writeFile(path.join(repoPath, "helper.ts"), "export const helper = 1;\n", "utf8");
    const planned = await app.inject({
      method: "POST",
      url: "/tasks/plan",
      payload: {
        repoPath,
        task: "task",
        workflowProfile: "bugfix",
        entryFile,
        verificationCommand: `${process.execPath} -e "console.log('route-focused-pass:' + process.argv[1])" "{filePath}"`
      }
    });
    assert.equal(planned.statusCode, 200);
    const body = planned.json() as any;
    const sessionId = body.sessionId as string;
    const approvalId = body.pendingApproval?.id as string;
    assert.ok(sessionId);
    assert.ok(approvalId);
    assert.equal(Array.isArray(body.recentHistory?.timeline), true);
    assert.equal(Array.isArray(body.recentHistory?.attempts), true);
    assert.ok(body.controlModel);
    assert.equal(body.pendingApproval?.patchFileCount, 2);
    assert.deepEqual(body.patchPreview?.filePatches?.map((item: any) => item.filePath), [entryFile, path.join(repoPath, "helper.ts")]);

    const listed = await app.inject({
      method: "GET",
      url: `/sessions/${sessionId}/approvals`
    });
    assert.equal(listed.statusCode, 200);

    const approved = await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/approvals/${approvalId}`,
      payload: { decision: "approve" }
    });
    assert.equal(approved.statusCode, 200);

    const resumed = await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/resume`,
      payload: {
        verificationCommand: `${process.execPath} -e "console.log('route-verify-ok')"`
      }
    });
    assert.equal(resumed.statusCode, 200);
    const resumeBody = resumed.json() as any;
    assert.equal(resumeBody.applied, true);
    assert.equal(resumeBody.verificationResult?.success, true);
    assert.equal(String(resumeBody.verificationResult?.stdout ?? "").includes("route-verify-ok"), true);
    assert.equal(resumeBody.patchApplyResult?.filesApplied.length, 2);
    assert.equal(resumeBody.patchApplyResult?.partial, false);
    assert.ok(resumeBody.unifiedVerification);
    assert.equal(Array.isArray(resumeBody.recentHistory?.timeline), true);
    assert.ok(resumeBody.controlModel);

    const latest = await app.inject({
      method: "GET",
      url: `/sessions/${sessionId}/result`
    });
    const latestBody = latest.json() as any;
    assert.equal(latestBody.latestResult?.patchApplyResult?.filesApplied.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
    await app.close();
  }
});

test("session resume reports partial multi-file apply conflict details", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-routes-multi-conflict-"));
  const entryFile = path.join(repoPath, "entry.ts");
  const helperFile = path.join(repoPath, "helper.ts");
  await fs.writeFile(entryFile, "const z = 1;\n", "utf8");
  await fs.writeFile(helperFile, "export const helper = 1;\n", "utf8");

  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({
            summary: "s",
            assumptions: ["a"],
            candidateFiles: [entryFile, helperFile],
            steps: ["step"],
            risks: ["r"],
            confidence: 0.5
          }) } }]
        })
      } as Response;
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({
          summary: "Prepared 2 file patches.",
          confidence: 0.8,
          filePatches: [
            {
              filePath: entryFile,
              beforeSnippet: "const z = 1;\n",
              afterSnippet: "const z = 2;\n",
              rationale: "Update entry.",
              confidence: 0.8
            },
            {
              filePath: helperFile,
              beforeSnippet: "export const helper = 1;\n",
              afterSnippet: "export const helper = 2;\n",
              rationale: "Update helper.",
              confidence: 0.8
            }
          ]
        }) } }]
      })
    } as Response;
  }) as typeof fetch;

  const app = await createApp();
  try {
    const planned = await app.inject({
      method: "POST",
      url: "/tasks/plan",
      payload: {
        repoPath,
        task: "task",
        workflowProfile: "bugfix",
        entryFile,
        verificationCommand: `${process.execPath} -e "console.log('route-focused-pass:' + process.argv[1])" "{filePath}"`
      }
    });
    const body = planned.json() as any;
    const sessionId = body.sessionId as string;
    const approvalId = body.pendingApproval?.id as string;

    await fs.writeFile(helperFile, "export const helper = 9;\n", "utf8");

    await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/approvals/${approvalId}`,
      payload: { decision: "approve" }
    });

    const resumed = await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/resume`,
      payload: {}
    });
    assert.equal(resumed.statusCode, 200);
    const resumeBody = resumed.json() as any;
    assert.equal(resumeBody.applied, true);
    assert.equal(resumeBody.patchApplyResult?.partial, true);
    assert.deepEqual(resumeBody.patchApplyResult?.filesApplied, [entryFile]);
    assert.deepEqual(resumeBody.patchApplyResult?.filesSkipped, [helperFile]);
    assert.equal(resumeBody.patchApplyResult?.conflicts[0]?.kind, "missing_anchor");
    assert.equal(resumeBody.remediationSummary.includes("still needs attention"), true);
    assert.equal(resumeBody.rePreviewAvailable, true);
    assert.equal(resumeBody.remediationFiles[0]?.filePath, helperFile);
  } finally {
    globalThis.fetch = originalFetch;
    await app.close();
  }
});

test("session repreview endpoint only regenerates unresolved files once", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-routes-repreview-"));
  const entryFile = path.join(repoPath, "entry.ts");
  const helperFile = path.join(repoPath, "helper.ts");
  await fs.writeFile(entryFile, "const z = 1;\n", "utf8");
  await fs.writeFile(helperFile, "export const helper = 1;\n", "utf8");

  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({
            summary: "s",
            assumptions: ["a"],
            candidateFiles: [entryFile, helperFile],
            steps: ["step"],
            risks: ["r"],
            confidence: 0.5
          }) } }]
        })
      } as Response;
    }
    if (callCount === 2) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({
            summary: "Prepared 2 file patches.",
            confidence: 0.8,
            filePatches: [
              {
                filePath: entryFile,
                beforeSnippet: "const z = 1;\n",
                afterSnippet: "const z = 2;\n",
                rationale: "Update entry.",
                confidence: 0.8
              },
              {
                filePath: helperFile,
                beforeSnippet: "export const helper = 1;\n",
                afterSnippet: "export const helper = 2;\n",
                rationale: "Update helper.",
                confidence: 0.8
              }
            ]
          }) } }]
        })
      } as Response;
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({
          summary: "Prepared 2 focused file patches.",
          confidence: 0.8,
          filePatches: [
            {
              filePath: helperFile,
              beforeSnippet: "export const helper = 9;\n",
              afterSnippet: "export const helper = 2;\n",
              rationale: "Retry helper only.",
              confidence: 0.82
            },
            {
              filePath: entryFile,
              beforeSnippet: "const z = 2;\n",
              afterSnippet: "const z = 3;\n",
              rationale: "This should be filtered out.",
              confidence: 0.9
            }
          ]
        }) } }]
      })
    } as Response;
  }) as typeof fetch;

  const app = await createApp();
  try {
    const planned = await app.inject({
      method: "POST",
      url: "/tasks/plan",
      payload: {
        repoPath,
        task: "task",
        workflowProfile: "bugfix",
        entryFile,
        verificationCommand: `${process.execPath} -e "console.log('route-focused-pass:' + process.argv[1])" "{filePath}"`
      }
    });
    const body = planned.json() as any;
    const sessionId = body.sessionId as string;
    const approvalId = body.pendingApproval?.id as string;

    await fs.writeFile(helperFile, "export const helper = 9;\n", "utf8");
    await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/approvals/${approvalId}`,
      payload: { decision: "approve" }
    });
    await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/resume`,
      payload: {}
    });

    const repreview = await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/repreview`,
      payload: {}
    });
    assert.equal(repreview.statusCode, 200);
    const repreviewBody = repreview.json() as any;
    assert.equal(repreviewBody.rePreviewResult?.targetFilePaths.length, 1);
    assert.deepEqual(repreviewBody.rePreviewResult?.targetFilePaths, [helperFile]);
    assert.deepEqual(repreviewBody.rePreviewResult?.patchPreview?.filePatches?.map((item: any) => item.filePath), [helperFile]);
    assert.equal(repreviewBody.rePreviewAvailable, false);
    assert.equal(repreviewBody.latestResult?.rePreviewResult?.patchPreview?.filePatches?.length, 1);

    const second = await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/repreview`,
      payload: {}
    });
    assert.equal(second.statusCode, 409);
  } finally {
    globalThis.fetch = originalFetch;
    await app.close();
  }
});

test("session remediation endpoints support file-scoped reapproval and apply", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-routes-remediation-apply-"));
  const entryFile = path.join(repoPath, "entry.ts");
  const helperFile = path.join(repoPath, "helper.ts");
  await fs.writeFile(entryFile, "const z = 1;\n", "utf8");
  await fs.writeFile(helperFile, "export const helper = 1;\n", "utf8");

  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({
            summary: "s",
            assumptions: ["a"],
            candidateFiles: [entryFile, helperFile],
            steps: ["step"],
            risks: ["r"],
            confidence: 0.5
          }) } }]
        })
      } as Response;
    }
    if (callCount === 2) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({
            summary: "Prepared 2 file patches.",
            confidence: 0.8,
            filePatches: [
              {
                filePath: entryFile,
                beforeSnippet: "const z = 1;\n",
                afterSnippet: "const z = 2;\n",
                rationale: "Update entry.",
                confidence: 0.8
              },
              {
                filePath: helperFile,
                beforeSnippet: "export const helper = 1;\n",
                afterSnippet: "export const helper = 2;\n",
                rationale: "Update helper.",
                confidence: 0.8
              }
            ]
          }) } }]
        })
      } as Response;
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({
          summary: "Prepared 1 focused file patch.",
          confidence: 0.82,
          filePatches: [
            {
              filePath: helperFile,
              beforeSnippet: "export const helper = 9;\n",
              afterSnippet: "export const helper = 2;\n",
              rationale: "Retry helper only.",
              confidence: 0.82
            }
          ]
        }) } }]
      })
    } as Response;
  }) as typeof fetch;

  const app = await createApp();
  try {
    const planned = await app.inject({
      method: "POST",
      url: "/tasks/plan",
      payload: { repoPath, task: "task", workflowProfile: "bugfix", entryFile }
    });
    const body = planned.json() as any;
    const sessionId = body.sessionId as string;

    await fs.writeFile(helperFile, "export const helper = 9;\n", "utf8");
    await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/approvals/${body.pendingApproval.id}`,
      payload: { decision: "approve" }
    });
    await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/resume`,
      payload: {}
    });
    await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/repreview`,
      payload: {}
    });

    const requestApproval = await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/remediation/reapproval`,
      payload: { filePath: helperFile }
    });
    assert.equal(requestApproval.statusCode, 200);
    const requestApprovalBody = requestApproval.json() as any;
    assert.equal(requestApprovalBody.approval?.action, "write_file_remediation");
    assert.equal(requestApprovalBody.approval?.scope, "remediation_file");
    assert.equal(requestApprovalBody.remediationFiles[0]?.followUp?.approval?.status, "pending");

    await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/approvals/${requestApprovalBody.approval.id}`,
      payload: { decision: "approve" }
    });

    const apply = await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/remediation/apply`,
      payload: { filePath: helperFile }
    });
    assert.equal(apply.statusCode, 200);
    const applyBody = apply.json() as any;
    assert.equal(applyBody.applyOutcome?.status, "applied");
    assert.ok(applyBody.remediationVerification);
    assert.ok(applyBody.selectedVerificationHints);
    assert.ok(typeof applyBody.verificationHintSummary === "string");
    assert.ok(typeof applyBody.verificationSelectionReason === "string");
    assert.deepEqual(applyBody.remediation?.unresolvedFiles, []);
    assert.equal(applyBody.remediationFiles[0]?.followUp?.approval?.status, "applied");
    assert.equal(applyBody.remediationFiles[0]?.followUp?.applyOutcome?.status, "applied");
    assert.ok(applyBody.remediationFiles[0]?.followUp?.verification?.status);
    assert.ok(applyBody.remediationFiles[0]?.followUp?.verification?.selectedVerificationHints);
    assert.equal(applyBody.remediationFiles[0]?.followUp?.resolved, true);
    assert.equal((await fs.readFile(entryFile, "utf8")).includes("const z = 2;"), true);
    assert.equal(await fs.readFile(helperFile, "utf8"), "export const helper = 2;\n");

    const secondApply = await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/remediation/apply`,
      payload: { filePath: helperFile }
    });
    assert.equal(secondApply.statusCode, 409);
  } finally {
    globalThis.fetch = originalFetch;
    await app.close();
  }
});

test("session history endpoints expose timeline and attempts", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-routes-history-"));
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const t = 1;\n", "utf8");

  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({
            summary: "s",
            assumptions: ["a"],
            candidateFiles: [entryFile],
            steps: ["step"],
            risks: ["r"],
            confidence: 0.5
          }) } }]
        })
      } as Response;
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({
          filePath: entryFile,
          beforeSnippet: "const t = 1;\n",
          afterSnippet: "const t = 2;\n",
          rationale: "r",
          confidence: 0.8
        }) } }]
      })
    } as Response;
  }) as typeof fetch;

  const app = await createApp();
  try {
    const planned = await app.inject({
      method: "POST",
      url: "/tasks/plan",
      payload: { repoPath, task: "task", workflowProfile: "bugfix", entryFile }
    });
    const planBody = planned.json() as any;
    const sessionId = planBody.sessionId as string;

    const timeline = await app.inject({
      method: "GET",
      url: `/sessions/${sessionId}/timeline`
    });
    assert.equal(timeline.statusCode, 200);
    const timelineBody = timeline.json() as any;
    assert.equal(timelineBody.timeline.some((event: any) => event.type === "task_planned"), true);

    const attempts = await app.inject({
      method: "GET",
      url: `/sessions/${sessionId}/attempts`
    });
    assert.equal(attempts.statusCode, 200);
    const attemptsBody = attempts.json() as any;
    assert.equal(attemptsBody.attempts.length, 1);

    const history = await app.inject({
      method: "GET",
      url: `/sessions/${sessionId}/history`
    });
    assert.equal(history.statusCode, 200);
    const historyBody = history.json() as any;
    assert.equal(Array.isArray(historyBody.timeline), true);
    assert.equal(Array.isArray(historyBody.attempts), true);
  } finally {
    globalThis.fetch = originalFetch;
    await app.close();
  }
});

test("session denial prevents apply on resume", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-routes-deny-"));
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const d = 1;\n", "utf8");

  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({
            summary: "s",
            assumptions: ["a"],
            candidateFiles: [entryFile],
            steps: ["step"],
            risks: ["r"],
            confidence: 0.5
          }) } }]
        })
      } as Response;
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({
          filePath: entryFile,
          beforeSnippet: "const d = 1;\n",
          afterSnippet: "const d = 3;\n",
          rationale: "r",
          confidence: 0.8
        }) } }]
      })
    } as Response;
  }) as typeof fetch;

  const app = await createApp();
  try {
    const planned = await app.inject({
      method: "POST",
      url: "/tasks/plan",
      payload: { repoPath, task: "task", workflowProfile: "bugfix", entryFile }
    });
    const body = planned.json() as any;
    const sessionId = body.sessionId as string;
    const approvalId = body.pendingApproval?.id as string;

    const denied = await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/approvals/${approvalId}`,
      payload: { decision: "deny" }
    });
    assert.equal(denied.statusCode, 200);

    const resumed = await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/resume`,
      payload: {
        verificationCommand: `${process.execPath} -e "process.exit(1)"`
      }
    });
    assert.equal(resumed.statusCode, 200);
    const resumeBody = resumed.json() as any;
    assert.equal(resumeBody.applied, false);
    assert.equal(resumeBody.refinementDecision?.reasonKind, "approval_denial");
    assert.equal(resumeBody.controlModel?.escalationDecision?.allowsApplyAfterApproval, false);
    assert.equal(typeof resumeBody.refinementInputSummary, "string");
    assert.equal(Array.isArray(resumeBody.selectedEvidence), true);
    assert.equal(Array.isArray(resumeBody.localizedTargets), true);
  } finally {
    globalThis.fetch = originalFetch;
    await app.close();
  }
});

test("session resume surfaces partial verification de-escalation", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-routes-partial-"));
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const pv = 1;\n", "utf8");

  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({
            summary: "s",
            assumptions: ["a"],
            candidateFiles: [entryFile],
            steps: ["step"],
            risks: ["r"],
            confidence: 0.5
          }) } }]
        })
      } as Response;
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({
          filePath: entryFile,
          beforeSnippet: "const pv = 1;\n",
          afterSnippet: "const pv = 2;\n",
          rationale: "r",
          confidence: 0.8
        }) } }]
      })
    } as Response;
  }) as typeof fetch;

  const app = await createApp();
  try {
    const planned = await app.inject({
      method: "POST",
      url: "/tasks/plan",
      payload: { repoPath, task: "task", workflowProfile: "bugfix", entryFile }
    });
    const body = planned.json() as any;
    const sessionId = body.sessionId as string;
    const approvalId = body.pendingApproval?.id as string;

    await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/approvals/${approvalId}`,
      payload: { decision: "approve" }
    });

    const resumed = await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/resume`,
      payload: {}
    });
    assert.equal(resumed.statusCode, 200);
    const resumeBody = resumed.json() as any;
    assert.equal(resumeBody.unifiedVerification?.overallStatus, "partial");
    assert.equal(resumeBody.controlModel?.refinementDecision?.reasonKind, "partial_verification");
    assert.equal(resumeBody.controlModel?.escalationDecision?.decision, "require_stronger_evidence");
    assert.equal(typeof resumeBody.refinementInputSummary, "string");
    assert.equal(Array.isArray(resumeBody.selectedVerificationSignals), true);
    assert.equal(typeof resumeBody.localizationSummary, "string");
  } finally {
    globalThis.fetch = originalFetch;
    await app.close();
  }
});

test("session resume response includes browser verification result", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-routes-browser-"));
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const br = 1;\n", "utf8");

  const originalFetch = globalThis.fetch;
  let llmCallCount = 0;
  globalThis.fetch = (async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : String(input);

    if (url.includes("/v1/chat/completions")) {
      llmCallCount += 1;
      if (llmCallCount === 1) {
        return {
          ok: true,
          json: async () => ({
            choices: [{ message: { content: JSON.stringify({
              summary: "s",
              assumptions: ["a"],
              candidateFiles: [entryFile],
              steps: ["step"],
              risks: ["r"],
              confidence: 0.5
            }) } }]
          })
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({
            filePath: entryFile,
            beforeSnippet: "const br = 1;\n",
            afterSnippet: "const br = 2;\n",
            rationale: "r",
            confidence: 0.8
          }) } }]
        })
      } as Response;
    }

    if (url.startsWith("http://localhost:3000")) {
      return {
        ok: true,
        status: 200,
        url: "http://localhost:3000/",
        text: async () => "<html><head><title>Local App</title></head><body><h1>Ready</h1></body></html>"
      } as Response;
    }

    throw new Error(`Unexpected fetch URL in test: ${url}`);
  }) as typeof fetch;

  const app = await createApp();
  try {
    const planned = await app.inject({
      method: "POST",
      url: "/tasks/plan",
      payload: { repoPath, task: "task", workflowProfile: "bugfix", entryFile }
    });
    const body = planned.json() as any;
    const sessionId = body.sessionId as string;
    const approvalId = body.pendingApproval?.id as string;

    await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/approvals/${approvalId}`,
      payload: { decision: "approve" }
    });

    const resumed = await app.inject({
      method: "POST",
      url: `/sessions/${sessionId}/resume`,
      payload: {
        browserVerification: {
          url: "http://localhost:3000"
        }
      }
    });
    assert.equal(resumed.statusCode, 200);
    const resumeBody = resumed.json() as any;
    assert.equal(resumeBody.applied, true);
    assert.equal(resumeBody.browserVerificationResult?.success, true);
    assert.equal(resumeBody.browserVerificationResult?.title, "Local App");
    assert.ok(resumeBody.unifiedVerification);
    assert.equal(Array.isArray(resumeBody.selectedEvidence), true);
    assert.equal(Array.isArray(resumeBody.localizedTargets), true);
  } finally {
    globalThis.fetch = originalFetch;
    await app.close();
  }
});

test("session persistence recovers pending approvals and latest result after restart", async () => {
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-routes-recovery-"));
  const storePath = path.join(rootPath, "sessions.json");
  const repoPath = path.join(rootPath, "repo");
  await fs.mkdir(repoPath, { recursive: true });
  const entryFile = path.join(repoPath, "entry.ts");
  await fs.writeFile(entryFile, "const p = 1;\n", "utf8");

  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({
            summary: "s",
            assumptions: ["a"],
            candidateFiles: [entryFile],
            steps: ["step"],
            risks: ["r"],
            confidence: 0.5
          }) } }]
        })
      } as Response;
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({
          filePath: entryFile,
          beforeSnippet: "const p = 1;\n",
          afterSnippet: "const p = 2;\n",
          rationale: "r",
          confidence: 0.8
        }) } }]
      })
    } as Response;
  }) as typeof fetch;

  const app1 = await createApp({ sessionStorePath: storePath });
  let sessionId = "";
  let approvalId = "";
  try {
    const planned = await app1.inject({
      method: "POST",
      url: "/tasks/plan",
      payload: { repoPath, task: "task", workflowProfile: "bugfix", entryFile }
    });
    assert.equal(planned.statusCode, 200);
    const body = planned.json() as any;
    sessionId = body.sessionId as string;
    approvalId = body.pendingApproval?.id as string;
    assert.ok(sessionId);
    assert.ok(approvalId);
  } finally {
    await app1.close();
  }

  const app2 = await createApp({ sessionStorePath: storePath });
  try {
    const approvals = await app2.inject({
      method: "GET",
      url: `/sessions/${sessionId}/approvals`
    });
    assert.equal(approvals.statusCode, 200);
    const approvalsBody = approvals.json() as any;
    assert.equal(approvalsBody.pendingApprovals?.length, 1);

    const latest = await app2.inject({
      method: "GET",
      url: `/sessions/${sessionId}/result`
    });
    assert.equal(latest.statusCode, 200);
    const latestBody = latest.json() as any;
    assert.equal(latestBody.latestResult?.plan?.summary, "s");
    assert.ok(latestBody.latestResult?.unifiedVerification);
    assert.ok(Array.isArray(latestBody.latestResult?.recentHistory?.timeline ?? []));

    await app2.inject({
      method: "POST",
      url: `/sessions/${sessionId}/approvals/${approvalId}`,
      payload: { decision: "approve" }
    });

    const resumed = await app2.inject({
      method: "POST",
      url: `/sessions/${sessionId}/resume`,
      payload: {}
    });
    assert.equal(resumed.statusCode, 200);
    const resumedBody = resumed.json() as any;
    assert.equal(resumedBody.applied, true);
  } finally {
    globalThis.fetch = originalFetch;
    await app2.close();
  }
});

test("session recovery status reports corrupt store errors", async () => {
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "session-routes-corrupt-"));
  const storePath = path.join(rootPath, "sessions.json");
  await fs.writeFile(storePath, "{bad", "utf8");

  const app = await createApp({ sessionStorePath: storePath });
  try {
    const status = await app.inject({
      method: "GET",
      url: "/sessions/recovery/status"
    });
    assert.equal(status.statusCode, 200);
    const body = status.json() as any;
    assert.equal(body.initialized, true);
    assert.equal(Array.isArray(body.loadErrors), true);
    assert.equal(body.loadErrors.length > 0, true);
  } finally {
    await app.close();
  }
});
