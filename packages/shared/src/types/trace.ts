import type {
  ContextPruneResult,
  ControlModelPatchEscalationDecision,
  ControlModelRefinementDecision,
  TargetedRefinementInputBundle,
  WorkflowKind
} from "./control-model.js";

export type ApprovalResult = "auto-approved" | "requires-approval" | "denied" | "cancelled";
export type ToolRiskLevel = "safe" | "moderate" | "risky" | "destructive";

export interface ToolGovernorDecisionTrace {
  traceId: string;
  action: string;
  risk: ToolRiskLevel;
  result: ApprovalResult;
  reason: string;
}

export interface ControlModelDecisionTrace {
  stage:
    | "task_classification"
    | "prompt_shape"
    | "workflow_autonomy"
    | "context_pruning"
    | "retry_strategy"
    | "refinement_decision"
    | "targeted_refinement"
    | "precision_localization"
    | "patch_escalation"
    | "partial_conflict_remediation"
    | "repreview_generation"
    | "remediation_reapproval"
    | "remediation_second_apply"
    | "remediation_verification_hints"
    | "remediation_reverification";
  summary: string;
  rationale: string[];
  selectedWorkflow?: WorkflowKind;
  nextStep?: string;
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
  controlModelDecisions: ControlModelDecisionTrace[];
  targetedRefinement: TargetedRefinementInputBundle | null;
}

export interface ContextTrace {
  contextSources: string[];
  repoIntelligenceContext: string;
  languageHintContext: string;
  grepContext: string;
  additionalFileContext: string;
  contextPruning: ContextPruneResult | null;
  refinementDecision: ControlModelRefinementDecision | null;
  escalationDecision: ControlModelPatchEscalationDecision | null;
  targetedRefinement: TargetedRefinementInputBundle | null;
  remediationSummary?: string | null;
  rePreviewSummary?: string | null;
  remediationVerificationHintSummary?: string | null;
  remediationVerificationSummary?: string | null;
}
