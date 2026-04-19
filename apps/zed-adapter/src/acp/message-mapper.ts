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
    latest: response.latestResult
      ? {
          plan: response.latestResult.plan,
          patchPreview: response.latestResult.patchPreview,
          executionTrace: response.latestResult.executionTrace,
          contextTrace: response.latestResult.contextTrace,
          toolGovernorAudit: response.latestResult.toolGovernorAudit,
          terminalVerification: response.latestResult.verificationResult,
          browserVerification: response.latestResult.browserVerificationResult
        }
      : null
  };
}
