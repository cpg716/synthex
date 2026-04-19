import type {
  AgentLatestSessionResponse,
  AgentPlanResponse,
  AgentResumeResponse,
  AgentSessionApprovalsResponse,
  BrowserVerificationInput
} from "../types.js";

export interface AgentServerClientConfig {
  baseUrl?: string;
}

export interface PlanTaskInput {
  sessionId?: string;
  repoPath: string;
  task: string;
  workflowProfile?: "bugfix" | "refactor" | "feature" | "investigation" | "test_fix" | "review";
  entryFile?: string;
  verificationCommand?: string;
  browserVerification?: BrowserVerificationInput;
}

export interface SessionInput {
  sessionId?: string;
  repoPath: string;
  task: string;
  workflowProfile?: "bugfix" | "refactor" | "feature" | "investigation" | "test_fix" | "review";
  entryFile?: string;
  verificationCommand?: string;
  browserVerification?: BrowserVerificationInput;
}

export class AgentServerClient {
  private readonly baseUrl: string;

  constructor(config: AgentServerClientConfig = {}) {
    this.baseUrl = (config.baseUrl ?? process.env.AGENT_SERVER_URL ?? "http://localhost:8787").replace(/\/+$/, "");
  }

  async planTask(input: PlanTaskInput): Promise<AgentPlanResponse> {
    return this.request<AgentPlanResponse>("/tasks/plan", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  async createOrContinueSession(input: SessionInput): Promise<AgentSessionApprovalsResponse> {
    return this.request<AgentSessionApprovalsResponse>("/sessions", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  async listPendingApprovals(sessionId: string): Promise<AgentSessionApprovalsResponse> {
    return this.request<AgentSessionApprovalsResponse>(`/sessions/${encodeURIComponent(sessionId)}/approvals`, {
      method: "GET"
    });
  }

  async decideApproval(
    sessionId: string,
    approvalId: string,
    decision: "approve" | "deny" | "cancel"
  ): Promise<{ sessionId: string; status: string }> {
    return this.request<{ sessionId: string; status: string }>(
      `/sessions/${encodeURIComponent(sessionId)}/approvals/${encodeURIComponent(approvalId)}`,
      {
        method: "POST",
        body: JSON.stringify({ decision })
      }
    );
  }

  async resumeSession(input: {
    sessionId: string;
    verificationCommand?: string;
    browserVerification?: BrowserVerificationInput;
  }): Promise<AgentResumeResponse> {
    const { sessionId, ...body } = input;
    return this.request<AgentResumeResponse>(`/sessions/${encodeURIComponent(sessionId)}/resume`, {
      method: "POST",
      body: JSON.stringify(body)
    });
  }

  async getLatestSessionResult(input: {
    sessionId?: string;
    repoPath?: string;
  }): Promise<AgentLatestSessionResponse> {
    if (input.sessionId) {
      return this.request<AgentLatestSessionResponse>(`/sessions/${encodeURIComponent(input.sessionId)}/result`, {
        method: "GET"
      });
    }
    if (input.repoPath) {
      const query = `repoPath=${encodeURIComponent(input.repoPath)}`;
      return this.request<AgentLatestSessionResponse>(`/sessions/latest?${query}`, {
        method: "GET"
      });
    }
    throw new Error("Either sessionId or repoPath is required for latest result lookup.");
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...(init.headers ?? {})
        }
      });
    } catch (error) {
      throw new Error(
        `Failed to reach agent-server at ${this.baseUrl} for ${init.method ?? "GET"} ${path}. ` +
        `Start agent-server first or set AGENT_SERVER_URL. ` +
        `Original error: ${error instanceof Error ? error.message : "unknown network error"}`
      );
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      const detail = text.trim().length > 0 ? ` ${text.trim()}` : "";
      throw new Error(
        `Agent server request failed for ${url} (${response.status} ${response.statusText}).${detail}`
      );
    }
    return response.json() as Promise<T>;
  }
}
