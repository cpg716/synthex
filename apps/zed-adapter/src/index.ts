import { createAgentManifest } from "./acp/agent-manifest.js";
import { ZedSessionBridge } from "./acp/session-bridge.js";
import type { ZedTaskRequest } from "./types.js";

export * from "./types.js";
export * from "./acp/agent-manifest.js";
export * from "./acp/message-mapper.js";
export * from "./acp/session-bridge.js";
export * from "./transport/agent-server-client.js";

async function main(): Promise<void> {
  const manifest = createAgentManifest();
  const bridge = new ZedSessionBridge();

  const sample: ZedTaskRequest = {
    task: "Sample task from zed-adapter startup check.",
    editorContext: {
      repoPath: process.cwd()
    }
  };

  console.info("[zed-adapter] ready", {
    manifest,
    sampleTaskShape: sample,
    hasBridge: Boolean(bridge)
  });
}

void main();
