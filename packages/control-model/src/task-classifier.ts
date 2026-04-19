import type { ControlModelTaskClassification } from "@synthex/shared";

export interface ClassifyTaskInput {
  task: string;
  entryFile?: string;
  hasBrowserVerification?: boolean;
  hasVerificationCommand?: boolean;
}

function looksUiTask(lower: string, entryFile?: string): boolean {
  return /\b(ui|ux|frontend|component|page|screen|layout|browser)\b/.test(lower)
    || /\.(tsx|jsx|css|html)$/.test(entryFile ?? "");
}

export function classifyTask(input: string | ClassifyTaskInput): ControlModelTaskClassification {
  const task = typeof input === "string" ? input : input.task;
  const entryFile = typeof input === "string" ? undefined : input.entryFile;
  const lower = task.toLowerCase();

  if (/\b(review|audit|inspect)\b/.test(lower)) {
    return { workflow: "review", confidence: 0.78, rationale: "Task language is review-oriented." };
  }
  if (/\b(test|failing test|test_fix|spec)\b/.test(lower)) {
    return { workflow: "test_fix", confidence: 0.84, rationale: "Task mentions tests or specs." };
  }
  if (/\b(refactor|rename|cleanup|simplify)\b/.test(lower)) {
    return { workflow: "refactor", confidence: 0.82, rationale: "Task language points to refactor work." };
  }
  if (/\b(bug|fix|broken|regression|error|failure)\b/.test(lower)) {
    return { workflow: "bugfix", confidence: 0.87, rationale: "Task language indicates a fix or regression." };
  }
  if (/\b(add|build|implement|support|create|feature)\b/.test(lower)) {
    return { workflow: "feature", confidence: 0.75, rationale: "Task language suggests feature implementation." };
  }
  if (looksUiTask(lower, entryFile)) {
    return { workflow: "feature", confidence: 0.62, rationale: "UI-oriented task defaulted to feature workflow." };
  }
  return {
    workflow: "investigation",
    confidence: 0.55,
    rationale: "Task did not strongly match a more specific workflow and defaults to investigation."
  };
}
