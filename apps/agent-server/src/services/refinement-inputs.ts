import { buildTargetedRefinementInput } from "@synthex/control-model";
import type {
  BrowserVerificationResult,
  ContextTrace,
  ControlModelRefinementDecision,
  ExecutionTrace,
  PatchPreview,
  TargetedRefinementInputBundle,
  UnifiedVerificationResult,
  VerificationResult,
  WorkflowKind
} from "@synthex/shared";

type TimelineEventLike = {
  type: string;
  summary: string;
  traceIds: string[];
};

type AttemptRecordLike = {
  outcome: string;
  status: string;
  blockedReason?: string;
  escalationSummary?: string;
  refinementSummary?: string;
  traceIds: string[];
};

type AuditRecordLike = {
  traceId: string;
  action: string;
  result: string;
  reason: string;
};

export function buildVerificationAwareRefinementInput(input: {
  workflow: WorkflowKind;
  reasonKind: ControlModelRefinementDecision["reasonKind"];
  verificationResult?: VerificationResult | null;
  browserVerificationResult?: BrowserVerificationResult | null;
  unifiedVerification?: UnifiedVerificationResult | null;
  executionTrace?: ExecutionTrace | null;
  contextTrace?: ContextTrace | null;
  timeline?: TimelineEventLike[];
  attempts?: AttemptRecordLike[];
  toolGovernorAudit?: AuditRecordLike[];
  patchPreview?: PatchPreview | null;
}): TargetedRefinementInputBundle | null {
  return buildTargetedRefinementInput({
    workflow: input.workflow,
    reasonKind: input.reasonKind,
    verificationResult: input.verificationResult ?? null,
    browserVerificationResult: input.browserVerificationResult ?? null,
    unifiedVerification: input.unifiedVerification ?? null,
    executionTrace: input.executionTrace ?? null,
    contextTrace: input.contextTrace ?? null,
    recentTimeline: input.timeline?.slice(-8).map((event) => ({
      type: event.type,
      summary: event.summary,
      traceIds: event.traceIds
    })),
    recentAttempts: input.attempts?.slice(-4).map((attempt) => ({
      outcome: attempt.outcome,
      status: attempt.status,
      blockedReason: attempt.blockedReason,
      escalationSummary: attempt.escalationSummary,
      refinementSummary: attempt.refinementSummary,
      traceIds: attempt.traceIds
    })),
    toolGovernorAudit: input.toolGovernorAudit?.slice(-10).map((record) => ({
      traceId: record.traceId,
      action: record.action,
      result: record.result,
      reason: record.reason
    })),
    patchPreview: input.patchPreview ?? null
  });
}
