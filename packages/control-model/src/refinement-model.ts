import type {
  ControlModelAutonomyHints,
  ControlModelPatchEscalationDecision,
  ControlModelRefinementDecision,
  RefinementReasonKind,
  WorkflowKind
} from "@synthex/shared";

export interface RecommendRefinementInput {
  workflow: WorkflowKind;
  reasonKind: RefinementReasonKind;
  autonomyHints?: ControlModelAutonomyHints;
  escalationDecision?: ControlModelPatchEscalationDecision | null;
  hasExistingRefinementPass?: boolean;
}

function stopDecision(
  input: RecommendRefinementInput,
  summary: string,
  rationale: string,
  nextStep: string,
  strategy: ControlModelRefinementDecision["strategy"] = "stop",
  autonomyChange: ControlModelRefinementDecision["autonomyChange"] = "deescalate",
  blocked = strategy === "stop"
): ControlModelRefinementDecision {
  return {
    reasonKind: input.reasonKind,
    strategy,
    shouldRetry: false,
    shouldAttemptRefinement: false,
    attempted: false,
    maxRefinementPasses: 1,
    contextMode: "preserve",
    toolPreference: "preserve",
    autonomyChange,
    moreActionRecommended: strategy !== "stop",
    blocked,
    rationale,
    nextStep,
    summary
  };
}

export function recommendRefinement(input: RecommendRefinementInput): ControlModelRefinementDecision {
  if (input.reasonKind === "none") {
    return stopDecision(
      input,
      "No refinement needed.",
      "The current result does not justify another bounded pass.",
      "No refinement recommended.",
      "stop",
      "preserve",
      false
    );
  }

  if (input.hasExistingRefinementPass) {
    return stopDecision(
      input,
      "Stop after one bounded refinement pass.",
      "This milestone allows only one refinement pass to avoid uncontrolled looping.",
      "Stop and surface the current rationale to the user."
    );
  }

  switch (input.reasonKind) {
    case "weak_patch_preview":
      return {
        reasonKind: input.reasonKind,
        strategy: "retry_with_tighter_context",
        shouldRetry: true,
        shouldAttemptRefinement: true,
        attempted: false,
        maxRefinementPasses: 1,
        contextMode: "tighter",
        toolPreference: "prefer_repo_intel",
        autonomyChange: "verification_escalation",
        moreActionRecommended: true,
        blocked: false,
        rationale: "A weak preview should narrow context and require stronger evidence before any apply path.",
        nextStep: "Retry once with tighter context and repo-intelligence favored over noisier search.",
        summary: "Retry once with tighter context before any escalation."
      };
    case "parsing_instability":
      return {
        reasonKind: input.reasonKind,
        strategy: "retry_with_reduced_context",
        shouldRetry: true,
        shouldAttemptRefinement: true,
        attempted: false,
        maxRefinementPasses: 1,
        contextMode: "reduced",
        toolPreference: "preserve",
        autonomyChange: "deescalate",
        moreActionRecommended: true,
        blocked: false,
        rationale: "Parsing instability often improves when the patch prompt and context are simpler.",
        nextStep: "Retry once with reduced context and a smaller evidence set.",
        summary: "Retry once with reduced context to stabilize parsing."
      };
    case "terminal_verification_failed":
      return {
        reasonKind: input.reasonKind,
        strategy: "retry_with_tighter_context",
        shouldRetry: input.workflow !== "investigation" && input.workflow !== "review",
        shouldAttemptRefinement: false,
        attempted: false,
        maxRefinementPasses: 1,
        contextMode: "tighter",
        toolPreference: "prefer_repo_intel",
        autonomyChange: "verification_escalation",
        moreActionRecommended: input.workflow !== "investigation" && input.workflow !== "review",
        blocked: input.workflow === "investigation" || input.workflow === "review",
        rationale: "Failed terminal verification should focus future work on the failing code path and test evidence.",
        nextStep: input.workflow === "investigation" || input.workflow === "review"
          ? "Stop and inspect the failing verification evidence in preview mode."
          : "Surface a tighter-context follow-up rather than retrying automatically after apply.",
        summary: input.workflow === "investigation" || input.workflow === "review"
          ? "Stop after terminal verification failure in a preview-first workflow."
          : "De-escalate after terminal verification failure and recommend a tighter follow-up."
      };
    case "browser_verification_failed":
      return stopDecision(
        input,
        "Keep the session preview-oriented after browser verification failed.",
        "Browser failures are higher risk for autonomous patch escalation and should preserve inspectability.",
        "Stop automatic refinement and keep the next step preview-only.",
        "remain_preview_only"
      );
    case "partial_verification":
      return {
        reasonKind: input.reasonKind,
        strategy: "require_stronger_verification",
        shouldRetry: false,
        shouldAttemptRefinement: false,
        attempted: false,
        maxRefinementPasses: 1,
        contextMode: "preserve",
        toolPreference: "preserve",
        autonomyChange: "verification_escalation",
        moreActionRecommended: true,
        blocked: false,
        rationale: "Partial verification should raise the evidence bar before any further apply path.",
        nextStep: "Request a stricter verification mode or missing verification target before another patch attempt.",
        summary: "Require stronger verification before further escalation."
      };
    case "approval_denial":
      return stopDecision(
        input,
        "Stop after approval denial.",
        "Approval denial is a user decision and should de-escalate autonomy instead of retrying.",
        "Stop and wait for explicit user direction."
      );
    case "preview_only_stop":
      return stopDecision(
        input,
        "Remain preview-only for this workflow.",
        "Preview-first workflows intentionally stop before apply.",
        "Surface the preview and wait for explicit iteration."
      );
    default:
      return stopDecision(
        input,
        "No refinement needed.",
        "The current result does not justify another bounded pass.",
        "No refinement recommended.",
        "stop",
        "preserve",
        false
      );
  }
}
