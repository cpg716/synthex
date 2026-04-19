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
