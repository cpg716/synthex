import assert from "node:assert/strict";
import test from "node:test";
import { AgentServerClient } from "./agent-server-client.js";

test("AgentServerClient maps task plan request payload", async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedBody = "";

  globalThis.fetch = (async (input, init) => {
    capturedUrl = String(input);
    capturedBody = String(init?.body ?? "");
    return {
      ok: true,
      json: async () => ({
        sessionId: "sess-1",
        sessionStatus: "active",
        workflowProfile: {
          name: "bugfix",
          autonomyLevel: "balanced",
          applyMode: "approval_gated",
          executionBudget: { maxSteps: 2, allowGrep: true, allowExtraFileRead: true },
          verificationDefaults: { terminal: "required", browser: "optional" },
          reasons: ["test"]
        },
        verificationPolicy: {
          workflow: "bugfix",
          terminal: "required",
          browser: "optional",
          applyMode: "approval_gated",
          autonomyLevel: "balanced",
          reasons: ["test"]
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
            reasons: ["test"]
          },
          terminal: null,
          browser: null,
          reasons: ["test"],
          summary: "Verification not run.",
          traceIds: [],
          sourceReferences: ["workflow:bugfix"],
          source: "verification-policy-v1"
        },
        controlModel: {
          selectedWorkflow: "bugfix",
          classification: {
            workflow: "bugfix",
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
            previewPreference: "approval_gated",
            preferRepoIntelligence: true,
            preferGrep: true,
            preferVerificationMode: "terminal_first",
            retryBias: "tighten_context",
            stopAfterPreview: false,
            rationale: ["test"],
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
          summary: "s",
          assumptions: [],
          candidateFiles: [],
          steps: [],
          risks: [],
          confidence: 0.5
        },
        patchPreview: null,
        verificationResult: null,
        browserVerificationResult: null,
        executionTrace: null,
        contextTrace: null,
        toolGovernorAudit: [],
        pendingApproval: null,
        recentHistory: {
          timeline: [],
          attempts: []
        }
      })
    } as Response;
  }) as typeof fetch;

  try {
    const client = new AgentServerClient({ baseUrl: "http://localhost:8787" });
    await client.planTask({
      repoPath: "/repo",
      task: "task",
      entryFile: "/repo/a.ts"
    });
    assert.equal(capturedUrl, "http://localhost:8787/tasks/plan");
    assert.equal(capturedBody.includes("\"entryFile\":\"/repo/a.ts\""), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AgentServerClient maps approval decision endpoint", async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  globalThis.fetch = (async (input) => {
    capturedUrl = String(input);
    return {
      ok: true,
      json: async () => ({ sessionId: "sess-1", status: "ready_to_resume" })
    } as Response;
  }) as typeof fetch;

  try {
    const client = new AgentServerClient({ baseUrl: "http://localhost:8787" });
    await client.decideApproval("sess-1", "approval-1", "approve");
    assert.equal(capturedUrl, "http://localhost:8787/sessions/sess-1/approvals/approval-1");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AgentServerClient maps latest session result endpoints", async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (input) => {
    urls.push(String(input));
    return {
      ok: true,
      json: async () => ({
        sessionId: "sess-2",
        status: "awaiting_approval",
        latestResult: null,
        pendingApprovals: [],
        recentHistory: {
          timeline: [],
          attempts: []
        }
      })
    } as Response;
  }) as typeof fetch;

  try {
    const client = new AgentServerClient({ baseUrl: "http://localhost:8787" });
    await client.getLatestSessionResult({ sessionId: "sess-2" });
    await client.getLatestSessionResult({ repoPath: "/repo" });
    assert.deepEqual(urls, [
      "http://localhost:8787/sessions/sess-2/result",
      "http://localhost:8787/sessions/latest?repoPath=%2Frepo"
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AgentServerClient surfaces helpful connectivity errors", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new TypeError("connect ECONNREFUSED 127.0.0.1:8787");
  }) as typeof fetch;

  try {
    const client = new AgentServerClient({ baseUrl: "http://localhost:8787" });
    await assert.rejects(
      () => client.planTask({
        repoPath: "/repo",
        task: "task"
      }),
      /Failed to reach agent-server at http:\/\/localhost:8787.*set AGENT_SERVER_URL/i
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
