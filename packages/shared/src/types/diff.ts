export interface PatchDiffMetadata {
  beforeLength: number;
  afterLength: number;
  beforeLines: number;
  afterLines: number;
  lineDelta: number;
}

export interface FilePatchPreviewEntry {
  filePath: string;
  beforeSnippet: string;
  afterSnippet: string;
  rationale: string;
  confidence: number;
  diffMetadata?: PatchDiffMetadata;
}

export interface PatchPreview {
  filePath: string;
  beforeSnippet: string;
  afterSnippet: string;
  rationale: string;
  confidence: number;
  diffMetadata?: PatchDiffMetadata;
  summary?: string;
  fileCount?: number;
  totalLineDelta?: number;
  filePatches?: FilePatchPreviewEntry[];
}

export type PatchApplyConflictKind =
  | "outside_repo"
  | "invalid_anchor"
  | "missing_anchor"
  | "ambiguous_anchor"
  | "duplicate_target"
  | "read_failed"
  | "write_failed"
  | "low_confidence";

export interface PatchApplyConflict {
  filePath: string;
  kind: PatchApplyConflictKind;
  reason: string;
}

export interface PatchApplyFileResult {
  filePath: string;
  status: "applied" | "skipped" | "conflict";
  matchCount: number | null;
  reason: string;
  confidence: number;
  conflictKind?: PatchApplyConflictKind;
}

export interface PatchApplyResult {
  filesAttempted: string[];
  filesApplied: string[];
  filesSkipped: string[];
  conflicts: PatchApplyConflict[];
  results: PatchApplyFileResult[];
  summary: string;
  partial: boolean;
  traceId: string;
  source: "patch-apply-v1";
}

export interface PatchRemediationFile {
  filePath: string;
  conflictKind: PatchApplyConflictKind | null;
  refusalReason: string;
  explanation: string;
  suggestedNextStep: string;
  rePreviewAllowed: boolean;
  evidenceSummary?: string;
}

export interface PatchRemediationSummary {
  filesApplied: string[];
  unresolvedFiles: string[];
  summary: string;
  remediationFiles: PatchRemediationFile[];
  rePreviewAvailable: boolean;
  rePreviewReason: string | null;
  source: "patch-remediation-v1";
}

export interface PatchRePreviewResult {
  targetFilePaths: string[];
  patchPreview: PatchPreview;
  summary: string;
  traceId: string;
  source: "patch-repreview-v1";
}

export type PatchRemediationApprovalStatus =
  | "not_requested"
  | "pending"
  | "approved"
  | "denied"
  | "cancelled"
  | "applied";

export interface PatchRemediationApprovalState {
  approvalId: string | null;
  status: PatchRemediationApprovalStatus;
  allowed: boolean;
  action: "write_file_remediation";
  summary: string;
  source: "patch-remediation-approval-v1";
}

export interface PatchRemediationApplyOutcome {
  filePath: string;
  status: "applied" | "skipped" | "conflict" | "blocked";
  summary: string;
  reason: string;
  confidence: number | null;
  conflictKind?: PatchApplyConflictKind;
  traceId: string;
  source: "patch-remediation-apply-v1";
}

export interface PatchRemediationVerification {
  filePath: string;
  selectedMode: "terminal" | "browser" | "not_available";
  modesUsed: Array<"terminal" | "browser">;
  attempted: boolean;
  status: "pass" | "fail" | "partial" | "blocked" | "not_available";
  summary: string;
  evidenceSummary?: string;
  selectedVerificationHints: PatchRemediationVerificationHints | null;
  verificationHintSummary?: string;
  selectionReason?: string;
  resolved: boolean;
  terminalCommand?: string;
  terminalTraceId?: string | null;
  browserUrl?: string | null;
  browserTraceId?: string | null;
  source: "patch-remediation-verification-v1";
}

export interface PatchRemediationVerificationHints {
  filePath: string;
  fileLanguage: string;
  workspaceScope: string | null;
  suggestedModes: Array<"terminal" | "browser">;
  uiVerificationPreference: "browser_preferred" | "terminal_preferred" | "not_suggested";
  likelyTestCommand: string | null;
  likelyLintCommand: string | null;
  likelyTypecheckCommand: string | null;
  selectedTerminalCommand: string | null;
  relatedFiles: string[];
  confidence: number;
  summary: string;
  rationale: string[];
  source: "patch-remediation-verification-hints-v1";
}

export interface PatchRemediationFollowUp {
  filePath: string;
  sourcePatch: FilePatchPreviewEntry | null;
  approval: PatchRemediationApprovalState;
  secondApplyAllowed: boolean;
  applyOutcome: PatchRemediationApplyOutcome | null;
  verification: PatchRemediationVerification | null;
  resolved: boolean;
  rationale: string;
}

export interface PatchRemediationFile {
  filePath: string;
  conflictKind: PatchApplyConflictKind | null;
  refusalReason: string;
  explanation: string;
  suggestedNextStep: string;
  rePreviewAllowed: boolean;
  evidenceSummary?: string;
  followUp: PatchRemediationFollowUp;
}
