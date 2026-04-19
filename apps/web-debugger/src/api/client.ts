export interface PlanResponse {
  sessionId?: string;
  sessionStatus?: string;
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
  verificationResult?: {
    command: string;
    cwd: string;
    stdout: string;
    stderr: string;
    exitCode: number | null;
    timedOut: boolean;
    success: boolean;
    summary: string;
    trace: {
      traceId: string;
      action: string;
      outputTruncated: boolean;
      durationMs: number;
    };
  } | null;
  browserVerificationResult?: {
    url: string;
    finalUrl: string;
    status: number | null;
    success: boolean;
    title: string | null;
    pageStateSummary: string;
    pageState: {
      headings: string[];
      links: string[];
      textSnippet: string;
    };
    error: string | null;
    trace: {
      traceId: string;
      action: string;
      outputTruncated: boolean;
      durationMs: number;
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
  pendingApproval?: {
    id: string;
    action: "write_file";
    status: "pending" | "approved" | "denied" | "cancelled" | "applied";
    reason: string;
    traceId: string;
    targetFilePath: string;
    createdAt: string;
  } | null;
}

export async function requestPlan(input: {
  sessionId?: string;
  repoPath: string;
  task: string;
  entryFile?: string;
  verificationCommand?: string;
  browserVerification?: {
    url: string;
    timeoutMs?: number;
    maxContentChars?: number;
  };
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

export interface SessionApprovalsResponse {
  sessionId: string;
  status: string;
  pendingApprovals: Array<{
    id: string;
    action: "write_file";
    status: "pending" | "approved" | "denied" | "cancelled" | "applied";
    reason: string;
    traceId: string;
    targetFilePath: string;
    createdAt: string;
  }>;
}

export async function listPendingApprovals(sessionId: string): Promise<SessionApprovalsResponse> {
  const response = await fetch(`http://localhost:8787/sessions/${sessionId}/approvals`);
  if (!response.ok) {
    throw new Error("Failed to list pending approvals");
  }
  return response.json() as Promise<SessionApprovalsResponse>;
}

export async function decideApproval(
  sessionId: string,
  approvalId: string,
  decision: "approve" | "deny" | "cancel"
): Promise<{ status: string }> {
  const response = await fetch(`http://localhost:8787/sessions/${sessionId}/approvals/${approvalId}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ decision })
  });
  if (!response.ok) {
    throw new Error("Failed to decide approval");
  }
  return response.json() as Promise<{ status: string }>;
}

export async function resumeSession(
  sessionId: string,
  input?: {
    verificationCommand?: string;
    browserVerification?: {
      url: string;
      timeoutMs?: number;
      maxContentChars?: number;
    };
  }
): Promise<{
  sessionId: string;
  status: string;
  applied: boolean;
  message: string;
  verificationResult: PlanResponse["verificationResult"];
  browserVerificationResult: PlanResponse["browserVerificationResult"];
  pendingApprovals: Array<{ id: string }>;
  latestResult: PlanResponse | null;
}> {
  const response = await fetch(`http://localhost:8787/sessions/${sessionId}/resume`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(input ?? {})
  });
  if (!response.ok) {
    throw new Error("Failed to resume session");
  }
  return response.json() as Promise<{
    sessionId: string;
    status: string;
    applied: boolean;
    message: string;
    verificationResult: PlanResponse["verificationResult"];
    browserVerificationResult: PlanResponse["browserVerificationResult"];
    pendingApprovals: Array<{ id: string }>;
    latestResult: PlanResponse | null;
  }>;
}
