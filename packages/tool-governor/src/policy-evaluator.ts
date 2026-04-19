import type { ToolRiskLevel } from "./classify-risk.js";

export type ApprovalResult = "auto-approved" | "requires-approval" | "denied" | "cancelled";

export interface PolicyInput {
  action: string;
  risk: ToolRiskLevel;
  cancelled?: boolean;
}

export interface PolicyDecision {
  action: string;
  risk: ToolRiskLevel;
  result: ApprovalResult;
  requiresApproval: boolean;
  reason: string;
}

export function evaluatePolicy(input: PolicyInput): PolicyDecision {
  if (input.cancelled) {
    return {
      action: input.action,
      risk: input.risk,
      result: "cancelled",
      requiresApproval: false,
      reason: "Action cancelled before execution."
    };
  }

  if (input.action === "apply_patch") {
    return {
      action: input.action,
      risk: input.risk,
      result: "requires-approval",
      requiresApproval: true,
      reason: "apply_patch is destructive and requires explicit approval."
    };
  }

  if (input.action.startsWith("write_file_remediation:")) {
    return {
      action: input.action,
      risk: input.risk,
      result: "requires-approval",
      requiresApproval: true,
      reason: "file-scoped remediation apply requires explicit approval."
    };
  }

  if (input.action === "write_file") {
    return {
      action: input.action,
      risk: input.risk,
      result: "requires-approval",
      requiresApproval: true,
      reason: "write_file is risky and requires explicit approval."
    };
  }

  if (input.risk === "safe" || input.risk === "moderate") {
    return {
      action: input.action,
      risk: input.risk,
      result: "auto-approved",
      requiresApproval: false,
      reason: "Policy auto-approves safe/moderate actions."
    };
  }

  return {
    action: input.action,
    risk: input.risk,
    result: "denied",
    requiresApproval: false,
    reason: "Action denied by default policy."
  };
}
