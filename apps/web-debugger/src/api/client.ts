export interface PlanResponse {
  classification?: {
    workflow: string;
    confidence: number;
    rationale: string;
  };
  promptShape?: {
    rewrittenTask: string;
    constraints: string[];
    likelyTargets: string[];
    suggestedTools: string[];
  };
  plan: {
    summary: string;
    assumptions: string[];
    candidateFiles: string[];
    steps: string[];
    risks: string[];
    confidence: number;
  };
  patchPreview: {
    filePath: string;
    beforeSnippet: string;
    afterSnippet: string;
    rationale: string;
    confidence: number;
  } | null;
}

export async function requestPlan(input: {
  repoPath: string;
  task: string;
  entryFile?: string;
}): Promise<PlanResponse> {
  const response = await fetch("http://localhost:8787/tasks/plan", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(input)
  });

  if (!response.ok) {
    throw new Error("Failed to request plan");
  }

  return response.json() as Promise<PlanResponse>;
}
