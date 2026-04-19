import Fastify from "fastify";
import cors from "@fastify/cors";
import { registerTaskRoutes } from "./routes/tasks.js";

export async function createApp() {
  const app = Fastify({ logger: true });
  await app.register(cors, { origin: true });

  app.get("/health", async () => ({ ok: true }));
  await registerTaskRoutes(app);

  return app;
}
