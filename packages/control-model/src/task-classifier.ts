import type { ControlModelTaskClassification } from "@local-cursor/shared";

export function classifyTask(task: string): ControlModelTaskClassification {
  const lower = task.toLowerCase();
  if (lower.includes("test")) return { workflow: "test_fix", confidence: 0.8, rationale: "Task mentions tests." };
  if (lower.includes("refactor")) return { workflow: "refactor", confidence: 0.8, rationale: "Task mentions refactor." };
  if (lower.includes("bug") || lower.includes("fix")) return { workflow: "bugfix", confidence: 0.85, rationale: "Task appears to be a fix." };
  if (lower.includes("feature")) return { workflow: "feature", confidence: 0.75, rationale: "Task mentions feature work." };
  return { workflow: "investigation", confidence: 0.5, rationale: "Defaulted to investigation." };
}
