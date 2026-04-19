import type { AgentPlanResponse, AgentResumeResponse, ZedResumeResult, ZedSessionStartResult } from "../types.js";

export function mapPlanResponseToZed(response: AgentPlanResponse): ZedSessionStartResult {
  return {
    sessionId: response.sessionId,
    sessionStatus: response.sessionStatus,
    plan: response.plan,
    patchPreview: response.patchPreview,
    executionTrace: response.executionTrace,
    contextTrace: response.contextTrace,
    toolGovernorAudit: response.toolGovernorAudit,
    terminalVerification: response.verificationResult,
    browserVerification: response.browserVerificationResult,
    pendingApproval: response.pendingApproval
  };
}

export function mapResumeResponseToZed(response: AgentResumeResponse): ZedResumeResult {
  return {
    sessionId: response.sessionId,
    status: response.status,
    applied: response.applied,
    message: response.message,
    pendingApprovals: response.pendingApprovals,
    terminalVerification: response.verificationResult,
    browserVerification: response.browserVerificationResult,
    latest: mapLatestResultSnapshot(response.latestResult)
  };
}

export function mapLatestResultSnapshot(latestResult: AgentResumeResponse["latestResult"]): ZedResumeResult["latest"] {
  return latestResult
    ? {
        plan: latestResult.plan,
        patchPreview: latestResult.patchPreview,
        executionTrace: latestResult.executionTrace,
        contextTrace: latestResult.contextTrace,
        toolGovernorAudit: latestResult.toolGovernorAudit,
        terminalVerification: latestResult.verificationResult,
        browserVerification: latestResult.browserVerificationResult
      }
    : null;
}
