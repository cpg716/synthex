export interface VerificationTraceMetadata {
  traceId: string;
  action: string;
  outputTruncated: boolean;
  durationMs: number;
}

export interface VerificationResult {
  command: string;
  cwd: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  success: boolean;
  summary: string;
  trace: VerificationTraceMetadata;
}

export interface BrowserVerificationInput {
  url: string;
  timeoutMs?: number;
  maxContentChars?: number;
}

export interface BrowserVerificationResult {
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
  trace: VerificationTraceMetadata;
}
