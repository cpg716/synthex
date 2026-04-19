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
          filePath: entryFile,
          beforeSnippet: "const z = 1;\n",
          afterSnippet: "const z = 3;\n",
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
      payload: { repoPath, task: "task", entryFile }
    });
    assert.equal(planned.statusCode, 200);
    const body = planned.json() as any;
    const sessionId = body.sessionId as string;
    const approvalId = body.pendingApproval?.id as string;
    assert.ok(sessionId);
    assert.ok(approvalId);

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
      payload: { repoPath, task: "task", entryFile }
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
  } finally {
    globalThis.fetch = originalFetch;
    await app.close();
  }
});
