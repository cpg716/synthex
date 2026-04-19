import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { spawn } from "node:child_process";
import path from "node:path";

interface OutboundLine {
  protocol?: string;
  kind: string;
  response?: {
    ok: boolean;
    requestId: string;
    type: string;
    data?: Record<string, unknown>;
    error?: Record<string, unknown>;
  };
  event?: {
    type: string;
    requestId: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

interface StubState {
  sessionId: string;
  approvalId: string;
}

const stubState: StubState = {
  sessionId: "sess-host-1",
  approvalId: "approval-host-1"
};

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, payload: unknown, status = 200): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(payload));
}

async function createStubServer(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer(async (req, res) => {
    const method = req.method ?? "GET";
    const url = req.url ?? "/";

    if (method === "POST" && url === "/sessions") {
      return sendJson(res, {
        sessionId: stubState.sessionId,
        status: "active",
        pendingApprovals: []
      });
    }

    if (method === "POST" && url === "/tasks/plan") {
      return sendJson(res, {
        sessionId: stubState.sessionId,
        sessionStatus: "awaiting_approval",
        classification: { workflow: "bugfix", confidence: 0.8, rationale: "stub" },
        promptShape: {
          rewrittenTask: "stub task",
          constraints: [],
          likelyTargets: [],
          suggestedTools: []
        },
        plan: {
          summary: "stub summary",
          assumptions: [],
          candidateFiles: [],
          steps: ["step"],
          risks: [],
          confidence: 0.7
        },
        patchPreview: {
          filePath: "/repo/src/file.ts",
          beforeSnippet: "before",
          afterSnippet: "after",
          rationale: "stub",
          confidence: 0.8
        },
        verificationResult: null,
        browserVerificationResult: null,
        executionTrace: null,
        contextTrace: null,
        toolGovernorAudit: [],
        pendingApproval: {
          id: stubState.approvalId,
          action: "write_file",
          status: "pending",
          reason: "approval required",
          traceId: "trace-host-1",
          targetFilePath: "/repo/src/file.ts",
          createdAt: new Date().toISOString()
        }
      });
    }

    if (method === "GET" && url === `/sessions/${stubState.sessionId}/approvals`) {
      return sendJson(res, {
        sessionId: stubState.sessionId,
        status: "awaiting_approval",
        pendingApprovals: [
          {
            id: stubState.approvalId,
            action: "write_file",
            status: "pending",
            reason: "approval required",
            traceId: "trace-host-1",
            targetFilePath: "/repo/src/file.ts",
            createdAt: new Date().toISOString()
          }
        ]
      });
    }

    if (method === "POST" && url === `/sessions/${stubState.sessionId}/approvals/${stubState.approvalId}`) {
      const raw = await readBody(req);
      const parsed = raw ? (JSON.parse(raw) as { decision?: string }) : {};
      return sendJson(res, {
        sessionId: stubState.sessionId,
        status: parsed.decision === "approve" ? "ready_to_resume" : "denied",
        approval: {
          id: stubState.approvalId
        }
      });
    }

    if (method === "POST" && url === `/sessions/${stubState.sessionId}/resume`) {
      return sendJson(res, {
        sessionId: stubState.sessionId,
        status: "applied",
        applied: true,
        message: "resumed from stub",
        verificationResult: null,
        browserVerificationResult: null,
        pendingApprovals: [],
        latestResult: {
          classification: {},
          promptShape: {},
          plan: {
            summary: "stub summary",
            assumptions: [],
            candidateFiles: [],
            steps: ["step"],
            risks: [],
            confidence: 0.7
          },
          patchPreview: {
            filePath: "/repo/src/file.ts",
            beforeSnippet: "before",
            afterSnippet: "after",
            rationale: "stub",
            confidence: 0.8
          },
          verificationResult: null,
          browserVerificationResult: null,
          executionTrace: null,
          contextTrace: null,
          toolGovernorAudit: []
        }
      });
    }

    sendJson(res, { error: `Unhandled route ${method} ${url}` }, 404);
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to bind stub server.");
  }
  const url = `http://127.0.0.1:${address.port}`;
  return {
    url,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      });
    }
  };
}

function sendLine(child: ReturnType<typeof spawn>, payload: object): void {
  child.stdin.write(`${JSON.stringify(payload)}\n`);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findResponse(lines: OutboundLine[], requestId: string): OutboundLine | undefined {
  return lines.find((line) => line.kind === "response" && line.response?.requestId === requestId);
}

async function main(): Promise<void> {
  const stub = await createStubServer();
  const packageRoot = process.cwd();
  const entryFile = path.resolve(packageRoot, "src/index.ts");
  const adapterProcess = spawn(process.execPath, ["--import", "tsx", entryFile], {
    cwd: packageRoot,
    env: {
      ...process.env,
      AGENT_SERVER_URL: stub.url
    },
    stdio: ["pipe", "pipe", "inherit"]
  });

  const lines: OutboundLine[] = [];
  let buffer = "";
  adapterProcess.stdout.setEncoding("utf8");
  adapterProcess.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) {
        continue;
      }
      lines.push(JSON.parse(trimmed) as OutboundLine);
    }
  });

  sendLine(adapterProcess, {
    requestId: "init",
    type: "initialize",
    payload: {
      host: "zed-host-validation",
      protocolVersion: "acp-stdio-v1"
    }
  });
  sendLine(adapterProcess, {
    requestId: "start",
    type: "start_task",
    payload: {
      task: "Validate host flow",
      editorContext: {
        repoPath: path.resolve(packageRoot, "..", "..")
      }
    }
  });

  await wait(600);

  sendLine(adapterProcess, {
    requestId: "approvals",
    type: "list_approvals",
    payload: {
      sessionId: stubState.sessionId
    }
  });
  sendLine(adapterProcess, {
    requestId: "decide",
    type: "decide_approval",
    payload: {
      sessionId: stubState.sessionId,
      approvalId: stubState.approvalId,
      decision: "approve"
    }
  });
  sendLine(adapterProcess, {
    requestId: "resume",
    type: "resume_session",
    payload: {
      sessionId: stubState.sessionId
    }
  });

  await wait(900);
  adapterProcess.kill("SIGTERM");
  await wait(100);
  await stub.close();

  const required = ["init", "start", "approvals", "decide", "resume"];
  for (const requestId of required) {
    const response = findResponse(lines, requestId);
    if (!response || !response.response?.ok) {
      throw new Error(`Missing/failed response for requestId=${requestId}`);
    }
  }

  process.stdout.write(`${JSON.stringify(lines, null, 2)}\n`);
}

void main();
