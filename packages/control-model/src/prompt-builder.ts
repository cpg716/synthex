import type { ControlModelPromptShape, WorkflowKind } from "@synthex/shared";

export interface BuildPromptShapeInput {
  task: string;
  workflow: WorkflowKind;
  entryFile?: string;
  preferRepoIntelligence?: boolean;
  preferGrep?: boolean;
}

export function buildPromptShape(input: string | BuildPromptShapeInput): ControlModelPromptShape {
  const task = typeof input === "string" ? input : input.task;
  const workflow = typeof input === "string" ? "investigation" : input.workflow;
  const entryFile = typeof input === "string" ? undefined : input.entryFile;
  const preferRepoIntelligence = typeof input === "string" ? true : input.preferRepoIntelligence !== false;
  const preferGrep = typeof input === "string" ? true : input.preferGrep !== false;
  const constraints = ["Prefer minimal changes", "Show a diff before applying changes"];

  if (workflow === "investigation" || workflow === "review") {
    constraints.push("Stay preview-first and avoid unnecessary apply suggestions");
  }
  if (workflow === "bugfix" || workflow === "test_fix" || workflow === "refactor") {
    constraints.push("Preserve behavior unless the task explicitly asks for a change");
  }

  const suggestedTools = ["read_file"];
  if (preferRepoIntelligence) {
    suggestedTools.push("repo_intelligence");
  }
  if (preferGrep) {
    suggestedTools.push("grep_search");
  }

  return {
    rewrittenTask: task.trim(),
    constraints,
    likelyTargets: entryFile ? [entryFile] : [],
    suggestedTools
  };
}
