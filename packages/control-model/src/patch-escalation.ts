import type {
  ControlModelPatchEscalationDecision,
  ControlModelRefinementDecision,
  UnifiedVerificationResult,
  WorkflowKind
} from "@synthex/shared";

export interface DecidePatchEscalationInput {
  workflow: WorkflowKind;
  patchConfidence: number | null;
  applyMode: "preview_only" | "approval_gated";
  unifiedVerification?: UnifiedVerificationResult | null;
  refinementDecision?: ControlModelRefinementDecision | null;
}

export function decidePatchEscalation(input: DecidePatchEscalationInput): ControlModelPatchEscalationDecision {
  if (input.applyMode === "preview_only" || input.workflow === "investigation" || input.workflow === "review") {
    return {
      decision: "keep_preview_only",
      reason: "The selected workflow stays preview-first and should not escalate to apply.",
      summary: "Keep the result preview-only.",
      requiresStrongerVerification: false,
      allowsApplyAfterApproval: false,
      blocked: false
    };
  }

  if (input.unifiedVerification?.overallStatus === "fail") {
    return {
      decision: "stop",
      reason: "Failed verification should block further patch escalation until the failure is understood.",
      summary: "Stop because verification failed.",
      requiresStrongerVerification: true,
      allowsApplyAfterApproval: false,
      blocked: true
    };
  }

  if (input.unifiedVerification?.overallStatus === "partial") {
    return {
      decision: "require_stronger_evidence",
      reason: "Partial verification leaves too much uncertainty for autonomous escalation.",
      summary: "Require stronger verification evidence before apply.",
      requiresStrongerVerification: true,
      allowsApplyAfterApproval: false,
      blocked: false
    };
  }

  if ((input.patchConfidence ?? 0) < 0.72) {
    return {
      decision: "require_stronger_evidence",
      reason: "Patch confidence is weak, so the system should not offer apply without stronger evidence.",
      summary: "Patch confidence is too weak for apply escalation.",
      requiresStrongerVerification: true,
      allowsApplyAfterApproval: false,
      blocked: false
    };
  }

  if (input.refinementDecision?.strategy === "remain_preview_only" || input.refinementDecision?.blocked) {
    return {
      decision: "keep_preview_only",
      reason: "The current refinement guidance de-escalates the session back to preview mode.",
      summary: "Keep the result preview-only after de-escalation.",
      requiresStrongerVerification: false,
      allowsApplyAfterApproval: false,
      blocked: false
    };
  }

  return {
    decision: "allow_apply_after_approval",
    reason: "The preview is strong enough to continue through the existing approval gate.",
    summary: "Allow apply after approval.",
    requiresStrongerVerification: false,
    allowsApplyAfterApproval: true,
    blocked: false
  };
}
