import type { ApprovalResult } from "./policy-evaluator.js";
import type { ToolRiskLevel } from "./classify-risk.js";

export interface ToolAuditRecord {
  traceId: string;
  sessionId: string;
  action: string;
  risk: ToolRiskLevel;
  result: ApprovalResult;
  reason: string;
  createdAt: string;
}

export class ToolAuditLog {
  private readonly records: ToolAuditRecord[] = [];

  append(record: ToolAuditRecord): void {
    this.records.push(record);
  }

  list(): ToolAuditRecord[] {
    return [...this.records];
  }
}
