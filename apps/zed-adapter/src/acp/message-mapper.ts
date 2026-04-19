import type { AgentPlanResponse, AgentResumeResponse, ZedResumeResult, ZedSessionStartResult } from "../types.js";

export function mapPlanResponseToZed(response: AgentPlanResponse): ZedSessionStartResult {
  return {
    sessionId: response.sessionId,
    sessionStatus: response.sessionStatus,
    workflowProfile: response.workflowProfile,
    verificationPolicy: response.verificationPolicy,
    unifiedVerification: response.unifiedVerification,
    targetedRefinement: response.targetedRefinement,
    controlModel: response.controlModel,
    refinementDecision: response.refinementDecision,
    escalationDecision: response.escalationDecision,
    refinementInputSummary: response.refinementInputSummary,
    selectedEvidence: response.selectedEvidence,
    implicatedFiles: response.implicatedFiles,
    localizedTargets: response.localizedTargets,
    selectedSnippets: response.selectedSnippets,
    selectedRanges: response.selectedRanges,
    evidenceToSnippetLinks: response.evidenceToSnippetLinks,
    selectedVerificationSignals: response.selectedVerificationSignals,
    localizationSummary: response.localizationSummary,
    refinementContextSummary: response.refinementContextSummary,
    refinementAttempted: response.refinementAttempted,
    moreActionBlocked: response.moreActionBlocked,
    plan: response.plan,
    patchPreview: response.patchPreview,
    patchApplyResult: response.patchApplyResult ?? null,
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
    targetedRefinement: response.targetedRefinement,
    controlModel: response.controlModel,
    refinementDecision: response.refinementDecision,
    escalationDecision: response.escalationDecision,
    refinementInputSummary: response.refinementInputSummary,
    selectedEvidence: response.selectedEvidence,
    implicatedFiles: response.implicatedFiles,
    localizedTargets: response.localizedTargets,
    selectedSnippets: response.selectedSnippets,
    selectedRanges: response.selectedRanges,
    evidenceToSnippetLinks: response.evidenceToSnippetLinks,
    selectedVerificationSignals: response.selectedVerificationSignals,
    localizationSummary: response.localizationSummary,
    refinementContextSummary: response.refinementContextSummary,
    refinementAttempted: response.refinementAttempted,
    moreActionBlocked: response.moreActionBlocked,
    unifiedVerification: response.unifiedVerification,
    patchApplyResult: response.patchApplyResult ?? null,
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
        targetedRefinement: latestResult.targetedRefinement,
        controlModel: latestResult.controlModel,
        refinementDecision: latestResult.refinementDecision,
        escalationDecision: latestResult.escalationDecision,
        refinementInputSummary: latestResult.refinementInputSummary,
        selectedEvidence: latestResult.selectedEvidence,
        implicatedFiles: latestResult.implicatedFiles,
        localizedTargets: latestResult.localizedTargets,
        selectedSnippets: latestResult.selectedSnippets,
        selectedRanges: latestResult.selectedRanges,
        evidenceToSnippetLinks: latestResult.evidenceToSnippetLinks,
        selectedVerificationSignals: latestResult.selectedVerificationSignals,
        localizationSummary: latestResult.localizationSummary,
        refinementContextSummary: latestResult.refinementContextSummary,
        refinementAttempted: latestResult.refinementAttempted,
        moreActionBlocked: latestResult.moreActionBlocked,
        plan: latestResult.plan,
        patchPreview: latestResult.patchPreview,
        patchApplyResult: latestResult.patchApplyResult ?? null,
        executionTrace: latestResult.executionTrace,
        contextTrace: latestResult.contextTrace,
        toolGovernorAudit: latestResult.toolGovernorAudit,
        terminalVerification: latestResult.verificationResult,
        browserVerification: latestResult.browserVerificationResult,
        recentHistory: latestResult.recentHistory
      }
    : null;
}
