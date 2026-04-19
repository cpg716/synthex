import type {
  ControlModelAutonomyHints,
  ControlModelRetryStrategy,
  RetryReasonKind,
  WorkflowKind
} from "@synthex/shared";

export interface RetryStrategyInput {
  reasonKind: RetryReasonKind;
  workflow: WorkflowKind;
  autonomyHints?: ControlModelAutonomyHints;
}

export function chooseRetryStrategy(input: RetryStrategyInput): ControlModelRetryStrategy {
  switch (input.reasonKind) {
    case "parsing_issue":
      return {
        reasonKind: input.reasonKind,
        strategy: "refine_patch",
        shouldRetry: true,
        nextStep: "Retry once with a stricter patch/JSON expectation and simpler output shape.",
        rationale: "The result shape was weak rather than the underlying task context.",
        summary: "Retry by tightening the expected output shape."
      };
    case "insufficient_context":
      return {
        reasonKind: input.reasonKind,
        strategy: "tighten_context",
        shouldRetry: true,
        nextStep: "Retry with narrower context selection and one stronger supporting file/snippet.",
        rationale: "The task likely needs better context rather than more autonomy.",
        summary: "Retry by refining context selection."
      };
    case "weak_patch_proposal":
      return {
        reasonKind: input.reasonKind,
        strategy: "refine_patch",
        shouldRetry: true,
        nextStep: "Retry with the same workflow but a stronger patch prompt and pruned context.",
        rationale: "A patch was attempted but the proposal remained too weak.",
        summary: "Retry by asking for a stronger patch proposal."
      };
    case "failed_verification":
      return {
        reasonKind: input.reasonKind,
        strategy: input.workflow === "investigation" || input.workflow === "review" ? "stop" : "tighten_context",
        shouldRetry: !(input.workflow === "investigation" || input.workflow === "review"),
        nextStep: input.workflow === "investigation" || input.workflow === "review"
          ? "Stop after the failed verification and inspect the preview/result manually."
          : "Retry once after focusing context on the failing behavior and verification evidence.",
        rationale: "Verification failure should narrow context before any further attempt.",
        summary: input.workflow === "investigation" || input.workflow === "review"
          ? "Stop after failed verification in preview-oriented workflow."
          : "Retry once with tighter verification-focused context."
      };
    case "partial_verification":
      return {
        reasonKind: input.reasonKind,
        strategy: "rerun_verification",
        shouldRetry: false,
        nextStep: "Strengthen verification inputs or policy before another patch attempt.",
        rationale: "Partial verification should escalate evidence requirements rather than trigger another patch loop.",
        summary: "Require stronger verification before retrying."
      };
    case "approval_denial":
      return {
        reasonKind: input.reasonKind,
        strategy: "stop",
        shouldRetry: false,
        nextStep: "Stop after denial and keep the session in inspect/preview mode.",
        rationale: "User denial should halt autonomous retry for this change.",
        summary: "Stop because approval was denied."
      };
    case "preview_only_stop":
      return {
        reasonKind: input.reasonKind,
        strategy: "stop",
        shouldRetry: false,
        nextStep: "Stop after preview and wait for explicit iteration or workflow change.",
        rationale: "Preview-first workflows intentionally stop before apply.",
        summary: "Stop because the workflow is preview-first."
      };
    case "verification_not_configured":
      return {
        reasonKind: input.reasonKind,
        strategy: "rerun_verification",
        shouldRetry: false,
        nextStep: "Configure the missing verification target before retrying.",
        rationale: "The system should not invent verification inputs that were not provided.",
        summary: "Do not retry until verification is configured."
      };
    case "completed":
    default:
      return {
        reasonKind: input.reasonKind,
        strategy: input.autonomyHints?.retryBias === "refine_patch" ? "refine_patch" : "stop",
        shouldRetry: false,
        nextStep: "No retry recommended.",
        rationale: "The bounded orchestration layer does not need another attempt yet.",
        summary: "No retry recommended."
      };
  }
}
