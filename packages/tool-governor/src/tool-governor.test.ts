import assert from "node:assert/strict";
import test from "node:test";
import { classifyRisk } from "./classify-risk.js";
import { evaluatePolicy } from "./policy-evaluator.js";
import { ToolGovernor } from "./index.js";

test("classifyRisk maps actions correctly", () => {
  assert.equal(classifyRisk("read_file"), "safe");
  assert.equal(classifyRisk("repo_intelligence_query"), "moderate");
  assert.equal(classifyRisk("run_verification_command"), "moderate");
  assert.equal(classifyRisk("open_page"), "moderate");
  assert.equal(classifyRisk("inspect_page"), "moderate");
  assert.equal(classifyRisk("run_browser_verification"), "moderate");
  assert.equal(classifyRisk("write_file"), "risky");
  assert.equal(classifyRisk("apply_patch"), "destructive");
});

test("policy evaluator outcomes are stable", () => {
  const auto = evaluatePolicy({ action: "read_file", risk: "safe" });
  assert.equal(auto.result, "auto-approved");
  const verificationAuto = evaluatePolicy({ action: "run_verification_command", risk: "moderate" });
  assert.equal(verificationAuto.result, "auto-approved");
  const browserAuto = evaluatePolicy({ action: "run_browser_verification", risk: "moderate" });
  assert.equal(browserAuto.result, "auto-approved");

  const approval = evaluatePolicy({ action: "write_file", risk: "risky" });
  assert.equal(approval.result, "requires-approval");

  const cancelled = evaluatePolicy({ action: "grep_search", risk: "safe", cancelled: true });
  assert.equal(cancelled.result, "cancelled");

  const denied = evaluatePolicy({ action: "unknown_action", risk: "risky" });
  assert.equal(denied.result, "denied");
});

test("tool governor records audit and decisions", () => {
  const governor = new ToolGovernor();
  const decision = governor.evaluateAction({
    traceId: "trace-a",
    sessionId: "session-a",
    action: "grep_search"
  });

  assert.equal(decision.result, "auto-approved");
  const audit = governor.getAuditRecords();
  assert.equal(audit.length, 1);
  assert.equal(audit[0]?.action, "grep_search");
});

test("tool governor approval behavior for risky placeholders", () => {
  const governor = new ToolGovernor();
  const decision = governor.evaluateAction({
    traceId: "trace-b",
    sessionId: "session-b",
    action: "write_file"
  });

  assert.equal(decision.result, "requires-approval");
  assert.equal(decision.requiresApproval, true);
});
