import assert from "node:assert/strict";
import test from "node:test";
import { mapPlanResponseToZed, mapResumeResponseToZed } from "./message-mapper.js";
import type { AgentPlanResponse, AgentResumeResponse } from "../types.js";

const planResponse: AgentPlanResponse = {
  sessionId: "sess-1",
  sessionStatus: "awaiting_approval",
  classification: {},
  promptShape: {},
  plan: {
    summary: "s",
    assumptions: [],
    candidateFiles: [],
    steps: ["a"],
    risks: [],
    confidence: 0.5
  },
  patchPreview: null,
  verificationResult: null,
  browserVerificationResult: null,
  executionTrace: null,
  contextTrace: null,
  toolGovernorAudit: [],
  pendingApproval: null
};

test("mapPlanResponseToZed maps plan+trace+audit fields", () => {
  const mapped = mapPlanResponseToZed(planResponse);
  assert.equal(mapped.sessionId, "sess-1");
  assert.equal(mapped.sessionStatus, "awaiting_approval");
  assert.deepEqual(mapped.plan.steps, ["a"]);
});

test("mapResumeResponseToZed maps latest result fields", () => {
  const resumeResponse: AgentResumeResponse = {
    sessionId: "sess-1",
    status: "applied",
    applied: true,
    message: "ok",
    verificationResult: null,
    browserVerificationResult: null,
    pendingApprovals: [],
    latestResult: {
      classification: {},
      promptShape: {},
      plan: planResponse.plan,
      patchPreview: null,
      verificationResult: null,
      browserVerificationResult: null,
      executionTrace: null,
      contextTrace: null,
      toolGovernorAudit: []
    }
  };

  const mapped = mapResumeResponseToZed(resumeResponse);
  assert.equal(mapped.applied, true);
  assert.equal(mapped.latest?.plan.summary, "s");
});
