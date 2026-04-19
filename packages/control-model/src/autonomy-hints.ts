import type { ControlModelAutonomyHints, WorkflowKind } from "@synthex/shared";

export interface BuildAutonomyHintsInput {
  task: string;
  workflow: WorkflowKind;
  hasVerificationCommand?: boolean;
  hasBrowserVerification?: boolean;
}

function isUiTask(task: string): boolean {
  return /\b(ui|ux|frontend|page|screen|layout|browser|component)\b/i.test(task);
}

export function buildAutonomyHints(input: BuildAutonomyHintsInput): ControlModelAutonomyHints {
  const uiTask = isUiTask(input.task);
  const previewPreference = input.workflow === "investigation" || input.workflow === "review"
    ? "preview_first"
    : "approval_gated";
  const preferRepoIntelligence = input.workflow !== "investigation" || /\b(across|repo|usage|reference|symbol)\b/i.test(input.task);
  const preferGrep = /\b(find|usage|reference|grep|search|where)\b/i.test(input.task) || input.workflow === "bugfix" || input.workflow === "test_fix";
  const preferVerificationMode = uiTask && input.hasBrowserVerification
    ? (input.hasVerificationCommand ? "combined" : "browser_first")
    : input.hasVerificationCommand
      ? "terminal_first"
      : "minimal";
  const stopAfterPreview = previewPreference === "preview_first";
  const retryBias = stopAfterPreview
    ? "stop"
    : input.workflow === "bugfix" || input.workflow === "test_fix"
      ? "tighten_context"
      : "refine_patch";

  const rationale = [
    previewPreference === "preview_first"
      ? "Workflow remains preview-first."
      : "Workflow can continue to approval-gated apply.",
    preferRepoIntelligence
      ? "Repo intelligence should be consulted before widening context."
      : "Repo intelligence is not strongly required for this task.",
    preferGrep
      ? "Grep can help validate cross-file references."
      : "Grep is optional for this narrower task."
  ];

  return {
    previewPreference,
    preferRepoIntelligence,
    preferGrep,
    preferVerificationMode,
    retryBias,
    stopAfterPreview,
    rationale,
    summary: `Autonomy favors ${previewPreference === "preview_first" ? "preview-first" : "approval-gated"} execution with ${preferVerificationMode.replace("_", " ")} verification guidance.`
  };
}
