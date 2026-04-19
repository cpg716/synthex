import assert from "node:assert/strict";
import test from "node:test";
import { AcpRuntime } from "./runtime.js";
import type { RuntimeBridge } from "./runtime.js";
import type { ZedRuntimeEvent, ZedSessionStartResult } from "../types.js";

function buildTaskResult(sessionId: string): ZedSessionStartResult {
  return {
    sessionId,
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
      steps: ["step"],
      risks: [],
      confidence: 0.5
    },
    patchPreview: null,
    executionTrace: null,
    contextTrace: null,
    toolGovernorAudit: [],
    terminalVerification: null,
    browserVerification: null,
    presentation: {
      overview: {
        headline: "bugfix session ready.",
        statusTone: "warning",
        workflowLabel: "bugfix · approval gated",
        verificationLabel: "not_run · unknown",
        approvalLabel: "No pending approvals",
        remediationLabel: "No remediation needed"
      },
      workflow: {
        profile: "bugfix",
        autonomyLevel: "balanced",
        applyMode: "approval_gated",
        summary: "test",
        blocked: false
      },
      verification: {
        status: "not_run",
        summary: "Verification not run.",
        selectedMode: "unknown",
        rationale: "No verification rationale recorded.",
        actionable: true
      },
      apply: {
        status: "not_started",
        summary: "Apply has not started yet.",
        appliedCount: 0,
        skippedCount: 0,
        unresolvedCount: 0,
        resolvedRemediationCount: 0,
        nextAction: "No immediate follow-up is required."
      },
      history: {
        attemptCount: 0,
        timelineEventCount: 0,
        approvalEventCount: 0,
        remediationEventCount: 0,
        verificationEventCount: 0,
        latestEventSummary: null,
        latestAttemptOutcome: null,
        drilldown: {
          categories: [],
          attemptNumbers: [],
          notableFiles: [],
          recommendedCategory: "all",
          jumpTargets: []
        }
      }
    },
    pendingApproval: null,
    recentHistory: {
      timeline: [],
      attempts: []
    }
  };
}

test("ACP runtime routes start_task and emits accepted/running/result events", async () => {
  const calls: string[] = [];
  const bridge: RuntimeBridge = {
    getSessionIdForWorkspace: () => "sess-1",
    ensureSession: async () => {
      calls.push("ensure");
      return { sessionId: "sess-1", status: "active", pendingApprovals: [] };
    },
    startOrContinueTask: async () => {
      calls.push("start");
      return buildTaskResult("sess-1");
    },
    listPendingApprovals: async () => ({ sessionId: "sess-1", status: "active", pendingApprovals: [] }),
    decideApproval: async () => ({ sessionId: "sess-1", status: "ready_to_resume" }),
    resumeSession: async () => ({
      sessionId: "sess-1",
      status: "applied",
      applied: true,
      message: "ok",
      workflowProfile: buildTaskResult("sess-1").workflowProfile,
      controlModel: buildTaskResult("sess-1").controlModel,
      refinementDecision: null,
      escalationDecision: null,
      refinementAttempted: false,
      moreActionBlocked: false,
      unifiedVerification: buildTaskResult("sess-1").unifiedVerification,
      pendingApprovals: [],
      terminalVerification: null,
      browserVerification: null,
      latest: null,
      recentHistory: {
        timeline: [],
        attempts: []
      }
    }),
    getLatestSessionResult: async () => ({
      sessionId: "sess-1",
      latest: null,
      recentHistory: {
        timeline: [],
        attempts: []
      }
    })
  };

  const runtime = new AcpRuntime({ bridge });
  const events: ZedRuntimeEvent[] = [];
  const response = await runtime.handleRequest(
    {
      requestId: "r1",
      type: "start_task",
      payload: {
        task: "task",
        editorContext: { repoPath: "/repo" }
      }
    },
    (event) => events.push(event)
  );

  assert.equal(response.ok, true);
  assert.deepEqual(calls, ["ensure", "start"]);
  assert.deepEqual(
    events.map((event) => event.type),
    ["task_accepted", "task_running", "mapped_result_available"]
  );
});

test("ACP runtime handles initialize handshake request", async () => {
  const bridge: RuntimeBridge = {
    getSessionIdForWorkspace: () => null,
    ensureSession: async () => ({ sessionId: "sess-1", status: "active", pendingApprovals: [] }),
    startOrContinueTask: async () => buildTaskResult("sess-1"),
    listPendingApprovals: async () => ({ sessionId: "sess-1", status: "active", pendingApprovals: [] }),
    decideApproval: async () => ({ sessionId: "sess-1", status: "ready_to_resume" }),
    resumeSession: async () => ({
      sessionId: "sess-1",
      status: "applied",
      applied: true,
      message: "ok",
      workflowProfile: buildTaskResult("sess-1").workflowProfile,
      controlModel: buildTaskResult("sess-1").controlModel,
      refinementDecision: null,
      escalationDecision: null,
      refinementAttempted: false,
      moreActionBlocked: false,
      unifiedVerification: buildTaskResult("sess-1").unifiedVerification,
      pendingApprovals: [],
      terminalVerification: null,
      browserVerification: null,
      latest: null,
      recentHistory: {
        timeline: [],
        attempts: []
      }
    }),
    getLatestSessionResult: async () => ({
      sessionId: "sess-1",
      latest: null,
      recentHistory: {
        timeline: [],
        attempts: []
      }
    })
  };

  const runtime = new AcpRuntime({ bridge });
  const response = await runtime.handleRequest({
    requestId: "init-1",
    type: "initialize",
    payload: {
      host: "zed",
      protocolVersion: "acp-stdio-v1"
    }
  });

  assert.equal(response.ok, true);
  if (response.ok) {
    const data = response.data as Record<string, unknown>;
    assert.equal(data.protocol, "acp-stdio-v1");
    assert.equal(data.host, "zed");
  }
});

test("ACP runtime returns structured missing-session error", async () => {
  const bridge: RuntimeBridge = {
    getSessionIdForWorkspace: () => null,
    ensureSession: async () => ({ sessionId: "sess-x", status: "active", pendingApprovals: [] }),
    startOrContinueTask: async () => buildTaskResult("sess-x"),
    listPendingApprovals: async () => {
      throw new Error("No active session available for approvals.");
    },
    decideApproval: async () => ({ sessionId: "sess-x", status: "ready_to_resume" }),
    resumeSession: async () => ({
      sessionId: "sess-x",
      status: "applied",
      applied: true,
      message: "ok",
      workflowProfile: buildTaskResult("sess-x").workflowProfile,
      controlModel: buildTaskResult("sess-x").controlModel,
      refinementDecision: null,
      escalationDecision: null,
      refinementAttempted: false,
      moreActionBlocked: false,
      unifiedVerification: buildTaskResult("sess-x").unifiedVerification,
      pendingApprovals: [],
      terminalVerification: null,
      browserVerification: null,
      latest: null,
      recentHistory: {
        timeline: [],
        attempts: []
      }
    }),
    getLatestSessionResult: async () => {
      throw new Error("No active session available for latest result lookup.");
    }
  };

  const runtime = new AcpRuntime({ bridge });
  const response = await runtime.handleRequest({
    requestId: "r2",
    type: "list_approvals",
    payload: {}
  });

  assert.equal(response.ok, false);
  if (!response.ok) {
    assert.equal(response.error.code, "MISSING_SESSION_ID");
  }
});

test("ACP runtime maps approval mismatch error", async () => {
  const bridge: RuntimeBridge = {
    getSessionIdForWorkspace: () => "sess-y",
    ensureSession: async () => ({ sessionId: "sess-y", status: "active", pendingApprovals: [] }),
    startOrContinueTask: async () => buildTaskResult("sess-y"),
    listPendingApprovals: async () => ({ sessionId: "sess-y", status: "active", pendingApprovals: [] }),
    decideApproval: async () => {
      throw new Error("Approval not found: approval-123");
    },
    resumeSession: async () => ({
      sessionId: "sess-y",
      status: "applied",
      applied: true,
      message: "ok",
      workflowProfile: buildTaskResult("sess-y").workflowProfile,
      controlModel: buildTaskResult("sess-y").controlModel,
      unifiedVerification: buildTaskResult("sess-y").unifiedVerification,
      pendingApprovals: [],
      terminalVerification: null,
      browserVerification: null,
      latest: null,
      recentHistory: {
        timeline: [],
        attempts: []
      }
    }),
    getLatestSessionResult: async () => ({
      sessionId: "sess-y",
      latest: null,
      recentHistory: {
        timeline: [],
        attempts: []
      }
    })
  };

  const runtime = new AcpRuntime({ bridge });
  const response = await runtime.handleRequest({
    requestId: "r3",
    type: "decide_approval",
    payload: {
      approvalId: "approval-123",
      decision: "approve"
    }
  });

  assert.equal(response.ok, false);
  if (!response.ok) {
    assert.equal(response.error.code, "APPROVAL_MISMATCH");
  }
});

test("ACP runtime emits resumed_result_available and supports latest result lookup", async () => {
  const bridge: RuntimeBridge = {
    getSessionIdForWorkspace: () => "sess-z",
    ensureSession: async () => ({ sessionId: "sess-z", status: "active", pendingApprovals: [] }),
    startOrContinueTask: async () => buildTaskResult("sess-z"),
    listPendingApprovals: async () => ({ sessionId: "sess-z", status: "active", pendingApprovals: [] }),
    decideApproval: async () => ({ sessionId: "sess-z", status: "ready_to_resume" }),
    resumeSession: async () => ({
      sessionId: "sess-z",
      status: "applied",
      applied: true,
      message: "resumed",
      workflowProfile: buildTaskResult("sess-z").workflowProfile,
      controlModel: buildTaskResult("sess-z").controlModel,
      unifiedVerification: buildTaskResult("sess-z").unifiedVerification,
      pendingApprovals: [],
      terminalVerification: null,
      browserVerification: null,
      latest: {
        plan: buildTaskResult("sess-z").plan,
        recentHistory: {
          timeline: [],
          attempts: []
        }
      },
      recentHistory: {
        timeline: [],
        attempts: []
      }
    }),
    getLatestSessionResult: async () => ({
      sessionId: "sess-z",
      latest: {
        plan: buildTaskResult("sess-z").plan,
        recentHistory: {
          timeline: [],
          attempts: []
        }
      },
      recentHistory: {
        timeline: [],
        attempts: []
      }
    })
  };

  const runtime = new AcpRuntime({ bridge });
  const events: ZedRuntimeEvent[] = [];
  const resumed = await runtime.handleRequest(
    {
      requestId: "r4",
      type: "resume_session",
      payload: {}
    },
    (event) => events.push(event)
  );

  assert.equal(resumed.ok, true);
  assert.deepEqual(events.map((event) => event.type), ["resumed_result_available"]);

  const latest = await runtime.handleRequest({
    requestId: "r5",
    type: "get_latest_session_result",
    payload: { repoPath: "/repo" }
  });
  assert.equal(latest.ok, true);
});

test("ACP runtime returns malformed bridge response error", async () => {
  const bridge: RuntimeBridge = {
    getSessionIdForWorkspace: () => "sess-m",
    ensureSession: async () => ({ sessionId: "sess-m", status: "active", pendingApprovals: [] }),
    startOrContinueTask: async () => ({ sessionStatus: "broken" } as unknown as ZedSessionStartResult),
    listPendingApprovals: async () => ({ sessionId: "sess-m", status: "active", pendingApprovals: [] }),
    decideApproval: async () => ({ sessionId: "sess-m", status: "ready_to_resume" }),
    resumeSession: async () => ({
      sessionId: "sess-m",
      status: "applied",
      applied: true,
      message: "ok",
      workflowProfile: buildTaskResult("sess-m").workflowProfile,
      controlModel: buildTaskResult("sess-m").controlModel,
      unifiedVerification: buildTaskResult("sess-m").unifiedVerification,
      pendingApprovals: [],
      terminalVerification: null,
      browserVerification: null,
      latest: null,
      recentHistory: {
        timeline: [],
        attempts: []
      }
    }),
    getLatestSessionResult: async () => ({
      sessionId: "sess-m",
      latest: null,
      recentHistory: {
        timeline: [],
        attempts: []
      }
    })
  };

  const runtime = new AcpRuntime({ bridge });
  const response = await runtime.handleRequest({
    requestId: "r6",
    type: "continue_task",
    payload: {
      task: "task",
      editorContext: { repoPath: "/repo" }
    }
  });

  assert.equal(response.ok, false);
  if (!response.ok) {
    assert.equal(response.error.code, "MALFORMED_BRIDGE_RESPONSE");
  }
});

test("ACP runtime can fetch latest recovered result from bridge when cache is empty", async () => {
  let bridgeLatestCalls = 0;
  const bridge: RuntimeBridge = {
    getSessionIdForWorkspace: () => null,
    ensureSession: async () => ({ sessionId: "sess-recovered", status: "active", pendingApprovals: [] }),
    startOrContinueTask: async () => buildTaskResult("sess-recovered"),
    listPendingApprovals: async () => ({ sessionId: "sess-recovered", status: "active", pendingApprovals: [] }),
    decideApproval: async () => ({ sessionId: "sess-recovered", status: "ready_to_resume" }),
    resumeSession: async () => ({
      sessionId: "sess-recovered",
      status: "applied",
      applied: true,
      message: "ok",
      workflowProfile: buildTaskResult("sess-recovered").workflowProfile,
      controlModel: buildTaskResult("sess-recovered").controlModel,
      unifiedVerification: buildTaskResult("sess-recovered").unifiedVerification,
      pendingApprovals: [],
      terminalVerification: null,
      browserVerification: null,
      latest: null,
      recentHistory: {
        timeline: [],
        attempts: []
      }
    }),
    getLatestSessionResult: async () => {
      bridgeLatestCalls += 1;
      return {
        sessionId: "sess-recovered",
        latest: {
          plan: buildTaskResult("sess-recovered").plan,
          recentHistory: {
            timeline: [],
            attempts: []
          }
        },
        recentHistory: {
          timeline: [],
          attempts: []
        }
      };
    }
  };

  const runtime = new AcpRuntime({ bridge });
  const latest = await runtime.handleRequest({
    requestId: "r-recovered",
    type: "get_latest_session_result",
    payload: {
      repoPath: "/repo"
    }
  });

  assert.equal(latest.ok, true);
  assert.equal(bridgeLatestCalls, 1);
  if (latest.ok) {
    const data = latest.data as Record<string, unknown>;
    assert.equal(data.sessionId, "sess-recovered");
  }
});
