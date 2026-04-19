import Fastify from "fastify";
import cors from "@fastify/cors";
import { registerTaskRoutes } from "./routes/tasks.js";
import { registerSessionRoutes } from "./routes/sessions.js";
import { initializeSessionStore } from "./services/session-service.js";

export interface CreateAppOptions {
  sessionStorePath?: string;
}

export async function createApp(options: CreateAppOptions = {}) {
  initializeSessionStore({
    storagePath: options.sessionStorePath
  });

  const app = Fastify({ logger: true });
  await app.register(cors, { origin: true });

  app.get("/health", async () => ({ ok: true }));
  await registerTaskRoutes(app);
  await registerSessionRoutes(app);

  return app;
}
