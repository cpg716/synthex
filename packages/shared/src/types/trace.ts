export type ApprovalResult = "auto-approved" | "requires-approval" | "denied" | "cancelled";
export type ToolRiskLevel = "safe" | "moderate" | "risky" | "destructive";

export interface ToolGovernorDecisionTrace {
  traceId: string;
  action: string;
  risk: ToolRiskLevel;
  result: ApprovalResult;
  reason: string;
}

export interface ExecutionTrace {
  traceId: string;
  stepsAttempted: string[];
  repoIntelligenceQuery: string | null;
  grepUsed: boolean;
  grepQuery: string | null;
  extraFileRead: string | null;
  selectedContextSources: string[];
  toolDecisions: ToolGovernorDecisionTrace[];
}

export interface ContextTrace {
  contextSources: string[];
  repoIntelligenceContext: string;
  languageHintContext: string;
  grepContext: string;
  additionalFileContext: string;
}
