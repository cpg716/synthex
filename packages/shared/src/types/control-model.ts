export type WorkflowKind =
  | "bugfix"
  | "refactor"
  | "feature"
  | "investigation"
  | "test_fix"
  | "review";

export interface ControlModelTaskClassification {
  workflow: WorkflowKind;
  confidence: number;
  rationale: string;
}

export interface ControlModelPromptShape {
  rewrittenTask: string;
  constraints: string[];
  likelyTargets: string[];
  suggestedTools: string[];
}

export interface ContextPruneResult {
  selectedFiles: string[];
  selectedSummaries: string[];
  droppedItems: string[];
  rationale: string;
}
