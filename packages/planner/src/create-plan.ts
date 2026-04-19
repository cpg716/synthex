import type { TaskPlan } from "@local-cursor/shared";
import { LMStudioClient } from "@local-cursor/lmstudio";

export interface CreatePlanInput {
  task: string;
  repoPath: string;
  fileContents?: string;
  entryFile?: string;
  client: LMStudioClient;
}

export async function createPlan(input: CreatePlanInput): Promise<TaskPlan> {
  const prompt = `
You are a senior coding planner.
Return valid JSON with keys:
summary, assumptions, candidateFiles, steps, risks, confidence.

Task:
${input.task}

Repo path:
${input.repoPath}

Entry file:
${input.entryFile ?? "unknown"}

Relevant file contents:
${input.fileContents ?? "none"}
`;

  const raw = await input.client.chat(prompt);

  try {
    return JSON.parse(raw) as TaskPlan;
  } catch {
    return {
      summary: "Failed to parse planner JSON; returning fallback plan.",
      assumptions: ["Planner output was not valid JSON."],
      candidateFiles: input.entryFile ? [input.entryFile] : [],
      steps: ["Inspect the relevant file.", "Refine the plan.", "Generate a patch preview."],
      risks: ["Planner format mismatch."],
      confidence: 0.2
    };
  }
}
