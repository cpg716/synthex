import { spawn } from "node:child_process";
import path from "node:path";

interface OutboundLine {
  kind: string;
  [key: string]: unknown;
}

function sendLine(child: ReturnType<typeof spawn>, payload: object): void {
  child.stdin.write(`${JSON.stringify(payload)}\n`);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<void> {
  const packageRoot = process.cwd();
  const entryFile = path.resolve(packageRoot, "src/index.ts");
  const adapterProcess = spawn(process.execPath, ["--import", "tsx", entryFile], {
    cwd: packageRoot,
    stdio: ["pipe", "pipe", "inherit"]
  });

  let buffer = "";
  const lines: OutboundLine[] = [];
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
      try {
        lines.push(JSON.parse(trimmed) as OutboundLine);
      } catch {
        lines.push({ kind: "parse_error", raw: trimmed });
      }
    }
  });

  await wait(250);
  sendLine(adapterProcess, {
    requestId: "init-1",
    type: "initialize",
    payload: {
      host: "local-validation",
      protocolVersion: "acp-stdio-v1"
    }
  });

  await wait(100);
  sendLine(adapterProcess, {
    requestId: "latest-1",
    type: "get_latest_session_result",
    payload: {
      repoPath: process.env.VALIDATE_REPO_PATH ?? path.resolve(packageRoot, "..", "..")
    }
  });

  const task = process.env.VALIDATE_TASK;
  const repoPath = process.env.VALIDATE_REPO_PATH ?? path.resolve(packageRoot, "..", "..");
  if (task) {
    sendLine(adapterProcess, {
      requestId: "start-1",
      type: "start_task",
      payload: {
        task,
        editorContext: {
          repoPath
        }
      }
    });
  }

  await wait(1200);
  adapterProcess.kill("SIGTERM");
  await wait(150);

  process.stdout.write(`${JSON.stringify(lines, null, 2)}\n`);
}

void main();
