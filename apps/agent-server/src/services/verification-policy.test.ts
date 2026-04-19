import assert from "node:assert/strict";
import test from "node:test";
import { buildUnifiedVerificationResult } from "./verification-policy.js";
import { resolveVerificationPolicy, resolveWorkflowProfile } from "./workflow-policy.js";

test("workflow policy resolves preview-only profile for investigation", () => {
  const profile = resolveWorkflowProfile({
    classification: {
      workflow: "investigation",
      confidence: 0.6,
      rationale: "default"
    }
  });
  assert.equal(profile.applyMode, "preview_only");
  assert.equal(profile.executionBudget.maxSteps, 1);
});

test("verification policy promotes browser to required for UI task when URL is provided", () => {
  const profile = resolveWorkflowProfile({
    classification: {
      workflow: "feature",
      confidence: 0.8,
      rationale: "feature"
    }
  });
  const policy = resolveVerificationPolicy({
    profile,
    task: "Update UI page component",
    browserVerification: { url: "http://localhost:3000" }
  });
  assert.equal(policy.browser, "required");
});

test("unified verification marks partial when required terminal verification did not run", () => {
  const profile = resolveWorkflowProfile({
    classification: {
      workflow: "bugfix",
      confidence: 0.9,
      rationale: "bug"
    }
  });
  const policy = resolveVerificationPolicy({
    profile,
    task: "Fix bug in auth flow"
  });
  const unified = buildUnifiedVerificationResult({
    policyDecision: policy,
    terminalVerification: null,
    browserVerification: null
  });
  assert.equal(unified.overallStatus, "partial");
  assert.equal(unified.verificationDecision, "incomplete");
});

test("unified verification marks fail when one verification fails", () => {
  const profile = resolveWorkflowProfile({
    classification: {
      workflow: "feature",
      confidence: 0.7,
      rationale: "feature"
    }
  });
  const policy = resolveVerificationPolicy({
    profile,
    task: "Add feature",
    verificationCommand: "pnpm test",
    browserVerification: { url: "http://localhost:3000" }
  });
  const unified = buildUnifiedVerificationResult({
    policyDecision: policy,
    terminalVerification: {
      command: "pnpm test",
      cwd: "/repo",
      stdout: "",
      stderr: "failed",
      exitCode: 1,
      timedOut: false,
      success: false,
      summary: "Tests failed",
      trace: {
        traceId: "t1",
        action: "run_verification_command",
        outputTruncated: false,
        durationMs: 10
      }
    },
    browserVerification: null
  });
  assert.equal(unified.overallStatus, "fail");
  assert.equal(unified.verificationDecision, "failed");
});

test("unified verification marks pass when run steps succeed", () => {
  const profile = resolveWorkflowProfile({
    classification: {
      workflow: "feature",
      confidence: 0.7,
      rationale: "feature"
    }
  });
  const policy = resolveVerificationPolicy({
    profile,
    task: "Add feature",
    verificationCommand: "pnpm test"
  });
  const unified = buildUnifiedVerificationResult({
    policyDecision: policy,
    terminalVerification: {
      command: "pnpm test",
      cwd: "/repo",
      stdout: "ok",
      stderr: "",
      exitCode: 0,
      timedOut: false,
      success: true,
      summary: "ok",
      trace: {
        traceId: "t2",
        action: "run_verification_command",
        outputTruncated: false,
        durationMs: 10
      }
    },
    browserVerification: null
  });
  assert.equal(unified.overallStatus, "pass");
  assert.equal(unified.verificationDecision, "verified");
});
