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
    diffMetadata?: {
      beforeLength: number;
      afterLength: number;
      beforeLines: number;
      afterLines: number;
      lineDelta: number;
    };
  } | null;
  executionTrace?: {
    traceId: string;
    stepsAttempted: string[];
    repoIntelligenceQuery: string | null;
    grepUsed: boolean;
    grepQuery: string | null;
    extraFileRead: string | null;
    selectedContextSources: string[];
    toolDecisions: Array<{
      traceId: string;
      action: string;
      risk: "safe" | "moderate" | "risky" | "destructive";
      result: "auto-approved" | "requires-approval" | "denied" | "cancelled";
      reason: string;
    }>;
  } | null;
  contextTrace?: {
    contextSources: string[];
    repoIntelligenceContext: string;
    languageHintContext: string;
    grepContext: string;
    additionalFileContext: string;
  } | null;
  toolGovernorAudit?: Array<{
    traceId: string;
    sessionId: string;
    action: string;
    risk: "safe" | "moderate" | "risky" | "destructive";
    result: "auto-approved" | "requires-approval" | "denied" | "cancelled";
    reason: string;
    createdAt: string;
  }>;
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
