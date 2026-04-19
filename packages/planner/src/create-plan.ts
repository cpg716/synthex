import type { TaskPlan } from "@local-cursor/shared";
import { LMStudioClient } from "@local-cursor/lmstudio";
import { plannerSystemPrompt } from "@local-cursor/prompts";
import { parsePlannerResponse } from "./planner-json.js";

export interface CreatePlanInput {
  task: string;
  repoPath: string;
  fileContents?: string;
  entryFile?: string;
  client: LMStudioClient;
}

export async function createPlan(input: CreatePlanInput): Promise<TaskPlan> {
  const prompt = `
${plannerSystemPrompt}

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
  console.info("[planner] raw planner response received", { rawResponse: raw });

  const parsed = parsePlannerResponse(raw);
  console.info("[planner] cleaned planner response", { cleanedResponse: parsed.cleaned });
  console.info("[planner] json extraction status", {
    extractionSucceeded: parsed.extractionSucceeded
  });

  if (parsed.plan) {
    console.info("[planner] fallback used", { fallbackUsed: false });
    return parsed.plan;
  }

  console.warn("[planner] planner parsing failed, using fallback", {
    error: parsed.error,
    extractedJson: parsed.extracted
  });
  console.info("[planner] fallback used", { fallbackUsed: true });

  return {
    summary: "Failed to parse planner JSON; returning fallback plan.",
    assumptions: ["Planner output was not valid TaskPlan JSON."],
    candidateFiles: input.entryFile ? [input.entryFile] : [],
    steps: ["Inspect the relevant file.", "Refine the plan.", "Generate a patch preview."],
    risks: ["Planner format mismatch."],
    confidence: 0.2
  };
}
