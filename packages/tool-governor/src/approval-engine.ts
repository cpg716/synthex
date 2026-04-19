import { classifyRisk, type ToolRiskLevel } from "./classify-risk.js";
import { ToolAuditLog, type ToolAuditRecord } from "./audit-log.js";
import { evaluatePolicy, type ApprovalResult, type PolicyDecision } from "./policy-evaluator.js";

export interface ApprovalRequest {
  traceId: string;
  sessionId: string;
  action: string;
  cancelled?: boolean;
}

export interface ApprovalDecision {
  traceId: string;
  sessionId: string;
  action: string;
  risk: ToolRiskLevel;
  result: ApprovalResult;
  requiresApproval: boolean;
  reason: string;
}

export class ApprovalEngine {
  private readonly sessionApprovals = new Map<string, Set<string>>();

  constructor(private readonly auditLog: ToolAuditLog) {}

  decide(request: ApprovalRequest): ApprovalDecision {
    const approvedSet = this.sessionApprovals.get(request.sessionId);
    if (approvedSet?.has(request.action)) {
      const decision: ApprovalDecision = {
        traceId: request.traceId,
        sessionId: request.sessionId,
        action: request.action,
        risk: classifyRisk(request.action),
        result: "auto-approved",
        requiresApproval: false,
        reason: "Action previously approved in this session."
      };
      this.audit(decision);
      return decision;
    }

    const risk = classifyRisk(request.action);
    const policy = evaluatePolicy({
      action: request.action,
      risk,
      cancelled: request.cancelled
    });

    const decision: ApprovalDecision = {
      traceId: request.traceId,
      sessionId: request.sessionId,
      action: request.action,
      risk,
      result: policy.result,
      requiresApproval: policy.requiresApproval,
      reason: policy.reason
    };

    if (decision.result === "auto-approved") {
      this.rememberApprovedAction(request.sessionId, request.action);
    }

    this.audit(decision);
    return decision;
  }

  rememberApprovedAction(sessionId: string, action: string): void {
    const set = this.sessionApprovals.get(sessionId) ?? new Set<string>();
    set.add(action);
    this.sessionApprovals.set(sessionId, set);
  }

  private audit(decision: ApprovalDecision): void {
    const record: ToolAuditRecord = {
      traceId: decision.traceId,
      sessionId: decision.sessionId,
      action: decision.action,
      risk: decision.risk,
      result: decision.result,
      reason: decision.reason,
      createdAt: new Date().toISOString()
    };
    this.auditLog.append(record);
  }
}
