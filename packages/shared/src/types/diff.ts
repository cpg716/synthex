export interface PatchPreview {
  filePath: string;
  beforeSnippet: string;
  afterSnippet: string;
  rationale: string;
  confidence: number;
}
