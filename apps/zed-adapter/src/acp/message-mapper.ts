import type { AgentPlanResponse, AgentResumeResponse, ZedResumeResult, ZedSessionStartResult } from "../types.js";

export function mapPlanResponseToZed(response: AgentPlanResponse): ZedSessionStartResult {
  return {
    sessionId: response.sessionId,
    sessionStatus: response.sessionStatus,
    workflowProfile: response.workflowProfile,
    verificationPolicy: response.verificationPolicy,
    unifiedVerification: response.unifiedVerification,
    controlModel: response.controlModel,
    refinementDecision: response.refinementDecision,
    escalationDecision: response.escalationDecision,
    refinementAttempted: response.refinementAttempted,
    moreActionBlocked: response.moreActionBlocked,
    plan: response.plan,
    patchPreview: response.patchPreview,
    executionTrace: response.executionTrace,
    contextTrace: response.contextTrace,
    toolGovernorAudit: response.toolGovernorAudit,
    terminalVerification: response.verificationResult,
    browserVerification: response.browserVerificationResult,
    pendingApproval: response.pendingApproval,
    recentHistory: response.recentHistory
  };
}

export function mapResumeResponseToZed(response: AgentResumeResponse): ZedResumeResult {
  return {
    sessionId: response.sessionId,
    status: response.status,
    applied: response.applied,
    message: response.message,
    workflowProfile: response.workflowProfile,
    controlModel: response.controlModel,
    refinementDecision: response.refinementDecision,
    escalationDecision: response.escalationDecision,
    refinementAttempted: response.refinementAttempted,
    moreActionBlocked: response.moreActionBlocked,
    unifiedVerification: response.unifiedVerification,
    pendingApprovals: response.pendingApprovals,
    terminalVerification: response.verificationResult,
    browserVerification: response.browserVerificationResult,
    latest: mapLatestResultSnapshot(response.latestResult),
    recentHistory: response.recentHistory
  };
}

export function mapLatestResultSnapshot(latestResult: AgentResumeResponse["latestResult"]): ZedResumeResult["latest"] {
  return latestResult
    ? {
        workflowProfile: latestResult.workflowProfile,
        verificationPolicy: latestResult.verificationPolicy,
        unifiedVerification: latestResult.unifiedVerification,
        controlModel: latestResult.controlModel,
        refinementDecision: latestResult.refinementDecision,
        escalationDecision: latestResult.escalationDecision,
        refinementAttempted: latestResult.refinementAttempted,
        moreActionBlocked: latestResult.moreActionBlocked,
        plan: latestResult.plan,
        patchPreview: latestResult.patchPreview,
        executionTrace: latestResult.executionTrace,
        contextTrace: latestResult.contextTrace,
        toolGovernorAudit: latestResult.toolGovernorAudit,
        terminalVerification: latestResult.verificationResult,
        browserVerification: latestResult.browserVerificationResult,
        recentHistory: latestResult.recentHistory
      }
    : null;
}
