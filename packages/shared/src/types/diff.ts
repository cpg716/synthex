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
