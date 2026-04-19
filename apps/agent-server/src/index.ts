import { createApp } from "./app.js";
import { buildAgentServerWarnings, formatPortConflictMessage, resolveAgentServerRuntimeConfig } from "./startup.js";

const port = Number(process.env.PORT ?? 8787);

const app = await createApp({ port });

try {
  await app.listen({ port, host: "0.0.0.0" });
} catch (error) {
  const code = typeof error === "object" && error && "code" in error ? (error as { code?: string }).code : undefined;
  if (code === "EADDRINUSE") {
    console.error(formatPortConflictMessage(port));
    process.exit(1);
  }
  throw error;
}

const runtime = resolveAgentServerRuntimeConfig(port);
console.log(`agent-server listening on ${port}`);
console.log(`health: ${runtime.healthUrl}`);
console.log(`ready: ${runtime.readyUrl}`);
console.log(`LM Studio: ${runtime.lmStudioBaseUrl} · model ${runtime.lmStudioModel}`);
console.log(`session store: ${runtime.sessionStorePath}`);

for (const warning of buildAgentServerWarnings(port)) {
  console.warn(`warning: ${warning}`);
}
