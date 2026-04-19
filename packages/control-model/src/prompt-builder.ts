import type { ControlModelPromptShape } from "@local-cursor/shared";

export function buildPromptShape(task: string): ControlModelPromptShape {
  return {
    rewrittenTask: task.trim(),
    constraints: ["Prefer minimal changes", "Show a diff before applying changes"],
    likelyTargets: [],
    suggestedTools: ["read_file", "grep_search"]
  };
}
