import assert from "node:assert/strict";
import test from "node:test";
import { ZedSessionBridge } from "./session-bridge.js";
import type { AgentPlanResponse, AgentResumeResponse, AgentSessionApprovalsResponse } from "../types.js";

test("ZedSessionBridge forwards editor context and tracks session per workspace", async () => {
  let capturedTask = "";
  let capturedEntryFile = "";

  const fakeClient = {
    async createOrContinueSession(): Promise<AgentSessionApprovalsResponse> {
      return { sessionId: "sess-ctx", status: "active", pendingApprovals: [] };
    },
    async planTask(input: { task: string; entryFile?: string }): Promise<AgentPlanResponse> {
      capturedTask = input.task;
      capturedEntryFile = input.entryFile ?? "";
      return {
        sessionId: "sess-ctx",
        sessionStatus: "awaiting_approval",
        workflowProfile: {
          name: "refactor",
          autonomyLevel: "balanced",
          applyMode: "approval_gated",
          executionBudget: { maxSteps: 2, allowGrep: true, allowExtraFileRead: true },
          verificationDefaults: { terminal: "required", browser: "optional" },
          reasons: ["test"]
        },
        verificationPolicy: {
          workflow: "refactor",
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
            workflow: "refactor",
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
          sourceReferences: ["workflow:refactor"],
          source: "verification-policy-v1"
        },
        classification: {
          workflow: "refactor",
          confidence: 0.8,
          rationale: "test"
        },
        promptShape: {
          rewrittenTask: "task",
          constraints: ["Prefer minimal changes"],
          likelyTargets: [],
          suggestedTools: ["read_file"]
        },
        controlModel: {
          selectedWorkflow: "refactor",
          classification: {
            workflow: "refactor",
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
          escalationDecision: null,
          targetedRefinement: null
        },
        refinementDecision: null,
        escalationDecision: null,
        refinementAttempted: false,
        moreActionBlocked: false,
        plan: {
          summary: "s",
          assumptions: [],
          candidateFiles: [],
          steps: ["step"],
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
      };
    },
    async listPendingApprovals(): Promise<AgentSessionApprovalsResponse> {
      return { sessionId: "sess-ctx", status: "awaiting_approval", pendingApprovals: [] };
    },
    async decideApproval(): Promise<{ sessionId: string; status: string }> {
      return { sessionId: "sess-ctx", status: "ready_to_resume" };
    },
    async resumeSession(): Promise<AgentResumeResponse> {
      return {
        sessionId: "sess-ctx",
        status: "applied",
        applied: true,
        message: "done",
        workflowProfile: null,
        controlModel: null,
        unifiedVerification: {
          overallStatus: "not_run",
          verificationDecision: "not_run",
          policyDecision: {
            workflow: "refactor",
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
          sourceReferences: ["workflow:refactor"],
          source: "verification-policy-v1"
        },
        verificationResult: null,
        browserVerificationResult: null,
        pendingApprovals: [],
        recentHistory: {
          timeline: [],
          attempts: []
        },
        latestResult: null
      };
    }
  };

  const bridge = new ZedSessionBridge({ client: fakeClient as any });
  await bridge.startOrContinueTask({
    task: "Refactor this function",
    editorContext: {
      repoPath: "/repo",
      currentFilePath: "/repo/src/a.ts",
      selectedText: "function oldName() {}",
      openFilePaths: ["/repo/src/a.ts", "/repo/src/b.ts"]
    }
  });

  assert.equal(bridge.getSessionIdForWorkspace("/repo"), "sess-ctx");
  assert.equal(capturedEntryFile, "/repo/src/a.ts");
  assert.equal(capturedTask.includes("Editor Context:"), true);
  assert.equal(capturedTask.includes("function oldName() {}"), true);
});

test("ZedSessionBridge approval and resume flow uses active session", async () => {
  const calls: string[] = [];
  const fakeClient = {
    async createOrContinueSession(): Promise<AgentSessionApprovalsResponse> {
      calls.push("session");
      return { sessionId: "sess-flow", status: "active", pendingApprovals: [] };
    },
    async planTask(): Promise<AgentPlanResponse> {
      calls.push("planTask");
      return {
        sessionId: "sess-flow",
        sessionStatus: "awaiting_approval",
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
          escalationDecision: null,
          targetedRefinement: null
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
      };
    },
    async listPendingApprovals(sessionId: string): Promise<AgentSessionApprovalsResponse> {
      calls.push(`list:${sessionId}`);
      return { sessionId, status: "awaiting_approval", pendingApprovals: [] };
    },
    async decideApproval(sessionId: string): Promise<{ sessionId: string; status: string }> {
      calls.push(`decide:${sessionId}`);
      return { sessionId, status: "ready_to_resume" };
    },
    async resumeSession(input: { sessionId: string }): Promise<AgentResumeResponse> {
      calls.push(`resume:${input.sessionId}`);
      return {
        sessionId: input.sessionId,
        status: "applied",
        applied: true,
        message: "ok",
        workflowProfile: null,
        controlModel: null,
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
        verificationResult: null,
        browserVerificationResult: null,
        pendingApprovals: [],
        recentHistory: {
          timeline: [],
          attempts: []
        },
        latestResult: null
      };
    }
  };

  const bridge = new ZedSessionBridge({ client: fakeClient as any });
  await bridge.ensureSession({
    task: "Task",
    editorContext: { repoPath: "/repo" }
  });
  await bridge.startOrContinueTask({
    task: "Task",
    editorContext: { repoPath: "/repo" }
  });
  await bridge.listPendingApprovals();
  await bridge.decideApproval({ approvalId: "a1", decision: "approve" });
  const resumed = await bridge.resumeSession();

  assert.equal(resumed.status, "applied");
  assert.deepEqual(calls, ["session", "planTask", "list:sess-flow", "decide:sess-flow", "resume:sess-flow"]);
});
