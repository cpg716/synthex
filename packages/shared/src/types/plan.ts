export interface TaskPlan {
  summary: string;
  assumptions: string[];
  candidateFiles: string[];
  steps: string[];
  risks: string[];
  confidence: number;
}
