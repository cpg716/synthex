import { fileURLToPath } from "node:url";
import { createAgentManifest } from "./acp/agent-manifest.js";
import { AcpIoBoundary } from "./acp/io-boundary.js";
import { AcpRuntime } from "./acp/runtime.js";
import { AcpTransport } from "./acp/transport.js";
import { ZedSessionBridge } from "./acp/session-bridge.js";

export * from "./types.js";
export * from "./acp/agent-manifest.js";
export * from "./acp/io-boundary.js";
export * from "./acp/message-mapper.js";
export * from "./acp/runtime.js";
export * from "./acp/transport.js";
export * from "./acp/session-bridge.js";
export * from "./transport/agent-server-client.js";

export function createAdapterRuntime() {
  const manifest = createAgentManifest();
  const bridge = new ZedSessionBridge();
  const runtime = new AcpRuntime({ bridge });
  const transport = new AcpTransport({ runtime });
  const ioBoundary = new AcpIoBoundary({ transport });
  return {
    manifest,
    bridge,
    runtime,
    transport,
    ioBoundary
  };
}

async function main(): Promise<void> {
  const { manifest, ioBoundary } = createAdapterRuntime();
  process.stderr.write(`[zed-adapter] starting ACP stdin/stdout boundary (${manifest.name}@${manifest.version})\n`);
  ioBoundary.start();

  process.on("SIGINT", () => {
    ioBoundary.stop();
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    ioBoundary.stop();
    process.exit(0);
  });
}

const isDirectExecution = process.argv[1] === fileURLToPath(import.meta.url);
if (isDirectExecution) {
  void main();
}
