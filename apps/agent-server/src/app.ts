import Fastify from "fastify";
import cors from "@fastify/cors";
import { registerTaskRoutes } from "./routes/tasks.js";
import { registerSessionRoutes } from "./routes/sessions.js";
import { initializeSessionStore } from "./services/session-service.js";
import { buildAgentServerReadiness } from "./startup.js";

export interface CreateAppOptions {
  sessionStorePath?: string;
  port?: number;
}

export async function createApp(options: CreateAppOptions = {}) {
  initializeSessionStore({
    storagePath: options.sessionStorePath
  });

  const app = Fastify({ logger: process.env.SYNTHEX_HTTP_LOGS === "true" });
  await app.register(cors, { origin: true });

  const port = options.port ?? Number(process.env.PORT ?? 8787);
  app.get("/health", async () => ({
    ok: true,
    service: "agent-server",
    port
  }));
  app.get("/ready", async () => buildAgentServerReadiness(port));
  await registerTaskRoutes(app);
  await registerSessionRoutes(app);

  return app;
}
