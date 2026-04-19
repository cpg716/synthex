import { spawn } from "node:child_process";
import path from "node:path";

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

export interface RunVerificationCommandInput {
  command: string;
  cwd: string;
  traceId: string;
  timeoutMs?: number;
  maxOutputChars?: number;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_OUTPUT_CHARS = 8_000;
const MAX_COMMAND_LENGTH = 500;

function sanitizeCommand(command: string): string {
  const trimmed = command.trim();
  if (!trimmed) {
    throw new Error("Verification command cannot be empty.");
  }
  if (trimmed.length > MAX_COMMAND_LENGTH) {
    throw new Error(`Verification command exceeds ${MAX_COMMAND_LENGTH} characters.`);
  }
  if (/[\0\r\n]/.test(trimmed)) {
    throw new Error("Verification command contains unsupported control characters.");
  }
  return trimmed;
}

function truncateOutput(value: string, maxChars: number): { value: string; truncated: boolean } {
  if (value.length <= maxChars) {
    return { value, truncated: false };
  }
  return { value: value.slice(0, maxChars), truncated: true };
}

function summarizeResult(
  command: string,
  exitCode: number | null,
  timedOut: boolean,
  stdout: string,
  stderr: string
): string {
  if (timedOut) {
    return `Command timed out: ${command}`;
  }
  if (exitCode === 0) {
    return `Command succeeded with exit code 0.`;
  }
  const firstErrorLine = stderr.split("\n").find((line) => line.trim().length > 0);
  const firstOutputLine = stdout.split("\n").find((line) => line.trim().length > 0);
  const hint = firstErrorLine ?? firstOutputLine ?? "No output";
  return `Command failed with exit code ${exitCode ?? "unknown"}: ${hint}`;
}

export async function runVerificationCommand(input: RunVerificationCommandInput): Promise<VerificationResult> {
  const command = sanitizeCommand(input.command);
  const cwd = path.resolve(input.cwd);
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxOutputChars = input.maxOutputChars ?? DEFAULT_MAX_OUTPUT_CHARS;
  const startedAt = Date.now();

  return await new Promise<VerificationResult>((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const child = spawn(command, {
      cwd,
      shell: true,
      stdio: ["ignore", "pipe", "pipe"]
    });

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => {
        if (!child.killed) {
          child.kill("SIGKILL");
        }
      }, 500);
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    child.on("close", (exitCode) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);

      const truncatedStdout = truncateOutput(stdout, maxOutputChars);
      const truncatedStderr = truncateOutput(stderr, maxOutputChars);
      const outputTruncated = truncatedStdout.truncated || truncatedStderr.truncated;
      const success = !timedOut && exitCode === 0;
      const trace: VerificationTraceMetadata = {
        traceId: input.traceId,
        action: "run_verification_command",
        outputTruncated,
        durationMs: Date.now() - startedAt
      };

      resolve({
        command,
        cwd,
        stdout: truncatedStdout.value,
        stderr: truncatedStderr.value,
        exitCode,
        timedOut,
        success,
        summary: summarizeResult(command, exitCode, timedOut, truncatedStdout.value, truncatedStderr.value),
        trace
      });
    });

    child.on("error", (error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      const trace: VerificationTraceMetadata = {
        traceId: input.traceId,
        action: "run_verification_command",
        outputTruncated: false,
        durationMs: Date.now() - startedAt
      };
      resolve({
        command,
        cwd,
        stdout: "",
        stderr: error.message,
        exitCode: null,
        timedOut: false,
        success: false,
        summary: `Command execution failed: ${error.message}`,
        trace
      });
    });
  });
}
