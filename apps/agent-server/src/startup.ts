import { getSessionStoreDiagnostics } from "./services/session-service.js";

export interface AgentServerReadiness {
  ok: boolean;
  service: "agent-server";
  port: number;
  healthUrl: string;
  readyUrl: string;
  config: {
    lmStudioBaseUrl: string;
    lmStudioModel: string;
    sessionStorePath: string;
    httpLogsEnabled: boolean;
  };
  warnings: string[];
  sessionStore: ReturnType<typeof getSessionStoreDiagnostics>;
}

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, "");
}

export function resolveAgentServerRuntimeConfig(port: number) {
  const lmStudioBaseUrl = normalizeBaseUrl(process.env.LM_STUDIO_BASE_URL ?? "http://127.0.0.1:1234/v1");
  const lmStudioModel = process.env.LM_STUDIO_MODEL ?? "qwen3.6-35b-a3b";
  const sessionStore = getSessionStoreDiagnostics();

  return {
    port,
    healthUrl: `http://127.0.0.1:${port}/health`,
    readyUrl: `http://127.0.0.1:${port}/ready`,
    lmStudioBaseUrl,
    lmStudioModel,
    sessionStorePath: sessionStore.storagePath,
    httpLogsEnabled: process.env.SYNTHEX_HTTP_LOGS === "true",
    sessionStore
  };
}

export function buildAgentServerWarnings(port: number): string[] {
  const config = resolveAgentServerRuntimeConfig(port);
  const warnings: string[] = [];

  if (!process.env.LM_STUDIO_BASE_URL?.trim()) {
    warnings.push(
      `LM Studio endpoint not set. Defaulting to ${config.lmStudioBaseUrl}. Set LM_STUDIO_BASE_URL if your local server uses a different host or port.`
    );
  }

  if (config.sessionStore.loadErrors.length > 0) {
    warnings.push(`Session recovery reported ${config.sessionStore.loadErrors.length} load error(s). Check /sessions/recovery/status for details.`);
  }

  if (config.sessionStore.saveErrors.length > 0) {
    warnings.push(`Session persistence reported ${config.sessionStore.saveErrors.length} save error(s). Check /sessions/recovery/status for details.`);
  }

  return warnings;
}

export function buildAgentServerReadiness(port: number): AgentServerReadiness {
  const config = resolveAgentServerRuntimeConfig(port);
  const warnings = buildAgentServerWarnings(port);

  return {
    ok: config.sessionStore.initialized && config.sessionStore.saveErrors.length === 0,
    service: "agent-server",
    port,
    healthUrl: config.healthUrl,
    readyUrl: config.readyUrl,
    config: {
      lmStudioBaseUrl: config.lmStudioBaseUrl,
      lmStudioModel: config.lmStudioModel,
      sessionStorePath: config.sessionStorePath,
      httpLogsEnabled: config.httpLogsEnabled
    },
    warnings,
    sessionStore: config.sessionStore
  };
}

export function formatPortConflictMessage(port: number): string {
  return [
    `Port ${port} is already in use, so agent-server could not start.`,
    `Stop the existing process or choose a different port with PORT=${port + 1}.`,
    `Helpful command: lsof -nP -iTCP:${port} -sTCP:LISTEN`
  ].join(" ");
}
