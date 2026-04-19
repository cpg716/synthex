export interface PatchDiffMetadata {
  beforeLength: number;
  afterLength: number;
  beforeLines: number;
  afterLines: number;
  lineDelta: number;
}

export interface PatchPreview {
  filePath: string;
  beforeSnippet: string;
  afterSnippet: string;
  rationale: string;
  confidence: number;
  diffMetadata?: PatchDiffMetadata;
}
