import { ApprovalEngine, type ApprovalDecision } from "./approval-engine.js";
import { ToolAuditLog } from "./audit-log.js";

export * from "./classify-risk.js";
export * from "./policy-evaluator.js";
export * from "./audit-log.js";
export * from "./approval-engine.js";

export class ToolGovernor {
  private readonly auditLog = new ToolAuditLog();
  private readonly approvalEngine = new ApprovalEngine(this.auditLog);

  evaluateAction(input: { traceId: string; sessionId: string; action: string; cancelled?: boolean }): ApprovalDecision {
    const decision = this.approvalEngine.decide(input);
    console.info("[tool-governor] decision", {
      traceId: decision.traceId,
      action: decision.action,
      risk: decision.risk,
      result: decision.result,
      reason: decision.reason
    });
    return decision;
  }

  getAuditRecords() {
    return this.auditLog.list();
  }

  rememberApproval(sessionId: string, action: string): void {
    this.approvalEngine.rememberApprovedAction(sessionId, action);
  }
}
