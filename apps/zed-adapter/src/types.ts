export interface ZedEditorContext {
  repoPath: string;
  currentFilePath?: string;
  selectedText?: string;
  openFilePaths?: string[];
}

export interface BrowserVerificationInput {
  url: string;
  timeoutMs?: number;
  maxContentChars?: number;
}

export interface TaskPlanShape {
  summary: string;
  assumptions: string[];
  candidateFiles: string[];
  steps: string[];
  risks: string[];
  confidence: number;
}

export interface PatchPreviewShape {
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
}

export interface ToolDecisionShape {
  traceId: string;
  action: string;
  risk: "safe" | "moderate" | "risky" | "destructive";
  result: "auto-approved" | "requires-approval" | "denied" | "cancelled";
  reason: string;
}

export interface ExecutionTraceShape {
  traceId: string;
  stepsAttempted: string[];
  repoIntelligenceQuery: string | null;
  grepUsed: boolean;
  grepQuery: string | null;
  extraFileRead: string | null;
  selectedContextSources: string[];
  toolDecisions: ToolDecisionShape[];
}

export interface ContextTraceShape {
  contextSources: string[];
  repoIntelligenceContext: string;
  languageHintContext: string;
  grepContext: string;
  additionalFileContext: string;
}

export interface TerminalVerificationShape {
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
}

export interface BrowserVerificationShape {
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
}

export interface PendingApprovalShape {
  id: string;
  action: "write_file";
  status: "pending" | "approved" | "denied" | "cancelled" | "applied";
  reason: string;
  traceId: string;
  targetFilePath: string;
  createdAt: string;
}

export interface AgentPlanResponse {
  sessionId: string;
  sessionStatus: string;
  classification?: unknown;
  promptShape?: unknown;
  plan: TaskPlanShape;
  patchPreview: PatchPreviewShape | null;
  verificationResult: TerminalVerificationShape | null;
  browserVerificationResult: BrowserVerificationShape | null;
  executionTrace: ExecutionTraceShape | null;
  contextTrace: ContextTraceShape | null;
  toolGovernorAudit: unknown[];
  pendingApproval: PendingApprovalShape | null;
}

export interface AgentSessionApprovalsResponse {
  sessionId: string;
  status: string;
  pendingApprovals: PendingApprovalShape[];
}

export interface AgentResumeResponse {
  sessionId: string;
  status: string;
  applied: boolean;
  message: string;
  verificationResult: TerminalVerificationShape | null;
  browserVerificationResult: BrowserVerificationShape | null;
  pendingApprovals: PendingApprovalShape[];
  latestResult: Omit<AgentPlanResponse, "sessionId" | "sessionStatus" | "pendingApproval"> | null;
}

export interface AgentLatestSessionResponse {
  sessionId: string;
  status: string;
  latestResult: AgentResumeResponse["latestResult"];
  pendingApprovals: PendingApprovalShape[];
}

export interface ZedTaskRequest {
  sessionId?: string;
  task: string;
  editorContext: ZedEditorContext;
  verificationCommand?: string;
  browserVerification?: BrowserVerificationInput;
}

export interface ZedSessionStartResult {
  sessionId: string;
  sessionStatus: string;
  plan: TaskPlanShape;
  patchPreview: PatchPreviewShape | null;
  executionTrace: ExecutionTraceShape | null;
  contextTrace: ContextTraceShape | null;
  toolGovernorAudit: unknown[];
  terminalVerification: TerminalVerificationShape | null;
  browserVerification: BrowserVerificationShape | null;
  pendingApproval: PendingApprovalShape | null;
}

export interface ZedResumeResult {
  sessionId: string;
  status: string;
  applied: boolean;
  message: string;
  pendingApprovals: PendingApprovalShape[];
  terminalVerification: TerminalVerificationShape | null;
  browserVerification: BrowserVerificationShape | null;
  latest: Omit<ZedSessionStartResult, "sessionId" | "sessionStatus" | "pendingApproval"> | null;
}

export type ZedRuntimeRequest =
  | {
      requestId: string;
      type: "initialize";
      payload: {
        host?: string;
        protocolVersion?: string;
      };
    }
  | {
      requestId: string;
      type: "start_task";
      payload: ZedTaskRequest;
    }
  | {
      requestId: string;
      type: "continue_task";
      payload: ZedTaskRequest;
    }
  | {
      requestId: string;
      type: "list_approvals";
      payload: {
        sessionId?: string;
      };
    }
  | {
      requestId: string;
      type: "decide_approval";
      payload: {
        sessionId?: string;
        approvalId: string;
        decision: "approve" | "deny" | "cancel";
      };
    }
  | {
      requestId: string;
      type: "resume_session";
      payload: {
        sessionId?: string;
        verificationCommand?: string;
        browserVerification?: BrowserVerificationInput;
      };
    }
  | {
      requestId: string;
      type: "get_latest_session_result";
      payload: {
        sessionId?: string;
        repoPath?: string;
      };
    };

export interface ZedRuntimeError {
  code:
    | "UNKNOWN_REQUEST_TYPE"
    | "MALFORMED_REQUEST_ENVELOPE"
    | "MISSING_SESSION_ID"
    | "APPROVAL_MISMATCH"
    | "BRIDGE_FAILURE"
    | "MALFORMED_BRIDGE_RESPONSE";
  message: string;
  details?: unknown;
}

export type ZedRuntimeResponse =
  | {
      ok: true;
      requestId: string;
      type: ZedRuntimeRequest["type"];
      data: unknown;
    }
  | {
      ok: false;
      requestId: string;
      type: ZedRuntimeRequest["type"];
      error: ZedRuntimeError;
    };

export type ZedRuntimeEvent =
  | {
      type: "task_accepted";
      requestId: string;
      sessionId?: string;
      detail?: string;
    }
  | {
      type: "task_running";
      requestId: string;
      sessionId?: string;
      detail?: string;
    }
  | {
      type: "mapped_result_available";
      requestId: string;
      sessionId: string;
      detail?: string;
    }
  | {
      type: "pending_approval_available";
      requestId: string;
      sessionId: string;
      detail?: string;
    }
  | {
      type: "resumed_result_available";
      requestId: string;
      sessionId: string;
      detail?: string;
    }
  | {
      type: "runtime_error";
      requestId: string;
      error: ZedRuntimeError;
    };

export type AcpIoOutboundMessage =
  | {
      protocol: "acp-stdio-v1";
      kind: "startup";
      adapter: string;
      version: string;
      timestamp: string;
      detail: string;
    }
  | {
      protocol: "acp-stdio-v1";
      kind: "event";
      event: ZedRuntimeEvent;
      timestamp: string;
    }
  | {
      protocol: "acp-stdio-v1";
      kind: "response";
      response: ZedRuntimeResponse;
      timestamp: string;
    }
  | {
      protocol: "acp-stdio-v1";
      kind: "transport_error";
      error: {
        code: "TRANSPORT_PARSE_FAILURE" | "TRANSPORT_PROCESSING_FAILURE";
        message: string;
        inputSnippet?: string;
      };
      timestamp: string;
    };
