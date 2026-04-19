import { createAgentManifest } from "./acp/agent-manifest.js";
import { AcpRuntime } from "./acp/runtime.js";
import { AcpTransport } from "./acp/transport.js";
import { ZedSessionBridge } from "./acp/session-bridge.js";
import type { ZedTaskRequest } from "./types.js";

export * from "./types.js";
export * from "./acp/agent-manifest.js";
export * from "./acp/message-mapper.js";
export * from "./acp/runtime.js";
export * from "./acp/transport.js";
export * from "./acp/session-bridge.js";
export * from "./transport/agent-server-client.js";

async function main(): Promise<void> {
  const manifest = createAgentManifest();
  const bridge = new ZedSessionBridge();
  const runtime = new AcpRuntime({ bridge });
  const transport = new AcpTransport({ runtime });

  const sample: ZedTaskRequest = {
    task: "Sample task from zed-adapter startup check.",
    editorContext: {
      repoPath: process.cwd()
    }
  };

  console.info("[zed-adapter] ready", {
    manifest,
    sampleTaskShape: sample,
    hasBridge: Boolean(bridge),
    hasRuntime: Boolean(runtime),
    hasTransport: Boolean(transport)
  });
}

void main();
