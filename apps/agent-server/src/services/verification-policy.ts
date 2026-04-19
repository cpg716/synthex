import type {
  BrowserVerificationResult,
  UnifiedVerificationResult,
  VerificationPolicyDecision,
  VerificationResult
} from "@local-cursor/shared";

function normalizeStep(input: {
  result: VerificationResult | BrowserVerificationResult | null;
  requirement: VerificationPolicyDecision["terminal"];
  source: "terminal" | "browser";
}): UnifiedVerificationResult["terminal"] {
  if (input.requirement === "skipped") {
    return {
      ran: false,
      requirement: input.requirement,
      status: "skipped",
      summary: "Skipped by policy.",
      traceId: null,
      source: input.source
    };
  }

  if (!input.result) {
    return {
      ran: false,
      requirement: input.requirement,
      status: "not_run",
      summary: "Not run.",
      traceId: null,
      source: input.source
    };
  }

  const success = input.source === "terminal"
    ? (input.result as VerificationResult).success
    : (input.result as BrowserVerificationResult).success;
  const summary = input.source === "terminal"
    ? (input.result as VerificationResult).summary
    : (input.result as BrowserVerificationResult).pageStateSummary || (input.result as BrowserVerificationResult).error || "Browser verification completed.";
  const traceId = input.result.trace.traceId;

  return {
    ran: true,
    requirement: input.requirement,
    status: success ? "pass" : "fail",
    summary,
    traceId,
    source: input.source
  };
}

export function buildUnifiedVerificationResult(input: {
  policyDecision: VerificationPolicyDecision;
  terminalVerification: VerificationResult | null;
  browserVerification: BrowserVerificationResult | null;
}): UnifiedVerificationResult {
  const terminal = normalizeStep({
    result: input.terminalVerification,
    requirement: input.policyDecision.terminal,
    source: "terminal"
  });
  const browser = normalizeStep({
    result: input.browserVerification,
    requirement: input.policyDecision.browser,
    source: "browser"
  });
  const reasons = [...input.policyDecision.reasons];
  const steps = [terminal, browser].filter((step): step is NonNullable<typeof step> => step !== null);
  const requiredNotRun = steps.some((step) => step.requirement === "required" && step.status === "not_run");
  const anyFail = steps.some((step) => step.status === "fail");
  const anyPass = steps.some((step) => step.status === "pass");
  const anyRan = steps.some((step) => step.ran);

  let overallStatus: UnifiedVerificationResult["overallStatus"] = "not_run";
  if (anyFail) {
    overallStatus = "fail";
    reasons.push("At least one verification step failed.");
  } else if (requiredNotRun) {
    overallStatus = "partial";
    reasons.push("A required verification step did not run.");
  } else if (anyPass) {
    overallStatus = "pass";
  } else if (anyRan) {
    overallStatus = "partial";
  }

  const verificationDecision = overallStatus === "pass"
    ? "verified"
    : overallStatus === "fail"
      ? "failed"
      : overallStatus === "partial"
        ? "incomplete"
        : "not_run";

  const traceIds = steps
    .map((step) => step.traceId)
    .filter((traceId): traceId is string => Boolean(traceId));
  const sourceReferences = [
    `workflow:${input.policyDecision.workflow}`,
    `autonomy:${input.policyDecision.autonomyLevel}`,
    `applyMode:${input.policyDecision.applyMode}`,
    ...traceIds.map((traceId) => `trace:${traceId}`)
  ];

  const summary = overallStatus === "pass"
    ? "Verification passed."
    : overallStatus === "fail"
      ? "Verification failed."
      : overallStatus === "partial"
        ? "Verification partially complete."
        : "Verification not run.";

  return {
    overallStatus,
    verificationDecision,
    policyDecision: input.policyDecision,
    terminal,
    browser,
    reasons,
    summary,
    traceIds,
    sourceReferences,
    source: "verification-policy-v1"
  };
}
