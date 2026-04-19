import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import test from "node:test";

interface OutboundLine {
  kind: string;
  response?: {
    ok: boolean;
    requestId: string;
    type: string;
  };
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, payload: unknown, status = 200): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(payload));
}

test("near-live host flow works over stdio boundary (start -> approval -> resume)", async () => {
  const sessionId = "sess-e2e";
  const approvalId = "approval-e2e";
  const server = createServer(async (req, res) => {
    const method = req.method ?? "GET";
    const url = req.url ?? "/";

    if (method === "POST" && url === "/sessions") {
      return sendJson(res, { sessionId, status: "active", pendingApprovals: [] });
    }
    if (method === "POST" && url === "/tasks/plan") {
      return sendJson(res, {
        sessionId,
        sessionStatus: "awaiting_approval",
        workflowProfile: {
          name: "bugfix",
          autonomyLevel: "balanced",
          applyMode: "approval_gated",
          executionBudget: { maxSteps: 2, allowGrep: true, allowExtraFileRead: true },
          verificationDefaults: { terminal: "required", browser: "optional" },
          reasons: ["stub"]
        },
        verificationPolicy: {
          workflow: "bugfix",
          terminal: "required",
          browser: "optional",
          applyMode: "approval_gated",
          autonomyLevel: "balanced",
          reasons: ["stub"]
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
            reasons: ["stub"]
          },
          terminal: null,
          browser: null,
          reasons: ["stub"],
          summary: "Verification not run.",
          traceIds: [],
          sourceReferences: ["workflow:bugfix"],
          source: "verification-policy-v1"
        },
        classification: {
          workflow: "bugfix",
          confidence: 0.8,
          rationale: "stub"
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
            rationale: "stub"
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
            rationale: ["stub"],
            summary: "autonomy"
          },
          retryStrategy: null,
          refinementDecision: null,
          escalationDecision: null
        },
        refinementDecision: null,
        escalationDecision: null,
        refinementAttempted: false,
        moreActionBlocked: false,
        plan: {
          summary: "stub",
          assumptions: [],
          candidateFiles: [],
          steps: ["step"],
          risks: [],
          confidence: 0.7
        },
        patchPreview: null,
        verificationResult: null,
        browserVerificationResult: null,
        executionTrace: null,
        contextTrace: null,
        toolGovernorAudit: [],
        recentHistory: {
          timeline: [],
          attempts: []
        },
        pendingApproval: {
          id: approvalId,
          action: "write_file",
          status: "pending",
          reason: "approval required",
          traceId: "trace-e2e",
          targetFilePath: "/repo/src/file.ts",
          createdAt: new Date().toISOString()
        }
      });
    }
    if (method === "GET" && url === `/sessions/${sessionId}/approvals`) {
      return sendJson(res, {
        sessionId,
        status: "awaiting_approval",
        pendingApprovals: [
          {
            id: approvalId,
            action: "write_file",
            status: "pending",
            reason: "approval required",
            traceId: "trace-e2e",
            targetFilePath: "/repo/src/file.ts",
            createdAt: new Date().toISOString()
          }
        ]
      });
    }
    if (method === "POST" && url === `/sessions/${sessionId}/approvals/${approvalId}`) {
      await readBody(req);
      return sendJson(res, {
        sessionId,
        status: "ready_to_resume",
        approval: { id: approvalId }
      });
    }
    if (method === "POST" && url === `/sessions/${sessionId}/resume`) {
      return sendJson(res, {
        sessionId,
        status: "applied",
        applied: true,
        message: "ok",
        workflowProfile: {
          name: "bugfix",
          autonomyLevel: "balanced",
          applyMode: "approval_gated",
          executionBudget: { maxSteps: 2, allowGrep: true, allowExtraFileRead: true },
          verificationDefaults: { terminal: "required", browser: "optional" },
          reasons: ["stub"]
        },
        controlModel: {
          selectedWorkflow: "bugfix",
          classification: {
            workflow: "bugfix",
            confidence: 0.8,
            rationale: "stub"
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
            rationale: ["stub"],
            summary: "autonomy"
          },
          retryStrategy: null,
          refinementDecision: null,
          escalationDecision: null
        },
        refinementDecision: null,
        escalationDecision: null,
        refinementAttempted: false,
        moreActionBlocked: false,
        unifiedVerification: {
          overallStatus: "not_run",
          verificationDecision: "not_run",
          policyDecision: {
            workflow: "bugfix",
            terminal: "required",
            browser: "optional",
            applyMode: "approval_gated",
            autonomyLevel: "balanced",
            reasons: ["stub"]
          },
          terminal: null,
          browser: null,
          reasons: ["stub"],
          summary: "Verification not run.",
          traceIds: [],
          sourceReferences: ["workflow:bugfix"],
          source: "verification-policy-v1"
        },
        verificationResult: null,
        browserVerificationResult: null,
        pendingApprovals: [],
        latestResult: null,
        recentHistory: {
          timeline: [],
          attempts: []
        }
      });
    }
    return sendJson(res, { error: `${method} ${url}` }, 404);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("failed to bind test server");
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const entryFile = path.resolve(process.cwd(), "src/index.ts");
  const child = spawn(process.execPath, ["--import", "tsx", entryFile], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      AGENT_SERVER_URL: baseUrl
    },
    stdio: ["pipe", "pipe", "inherit"]
  });

  let buffer = "";
  const lines: OutboundLine[] = [];
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) {
        continue;
      }
      lines.push(JSON.parse(trimmed) as OutboundLine);
    }
  });

  const send = (payload: object) => {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  };

  send({ requestId: "init", type: "initialize", payload: { host: "e2e", protocolVersion: "acp-stdio-v1" } });
  send({ requestId: "start", type: "start_task", payload: { task: "Do task", editorContext: { repoPath: "/repo" } } });
  await new Promise((resolve) => setTimeout(resolve, 800));
  send({ requestId: "approvals", type: "list_approvals", payload: { sessionId } });
  send({
    requestId: "decide",
    type: "decide_approval",
    payload: { sessionId, approvalId, decision: "approve" }
  });
  send({ requestId: "resume", type: "resume_session", payload: { sessionId } });

  await new Promise((resolve) => setTimeout(resolve, 2200));
  child.kill("SIGTERM");
  await new Promise((resolve) => setTimeout(resolve, 100));
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));

  const required = ["init", "start", "approvals", "decide", "resume"];
  for (const id of required) {
    const response = lines.find((line) => line.kind === "response" && line.response?.requestId === id);
    assert.ok(response, `missing response for ${id}`);
    assert.equal(response.response?.ok, true, `response for ${id} should be ok`);
  }
});
