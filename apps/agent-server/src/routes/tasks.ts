import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { createPlan } from "@local-cursor/planner";
import { readFileTool } from "@local-cursor/tools";
import { LMStudioClient } from "@local-cursor/lmstudio";
import { classifyTask, buildPromptShape } from "@local-cursor/control-model";

const requestSchema = z.object({
  repoPath: z.string().min(1),
  task: z.string().min(1),
  entryFile: z.string().optional()
});

export async function registerTaskRoutes(app: FastifyInstance): Promise<void> {
  app.post("/tasks/plan", async (request, reply) => {
    const parsed = requestSchema.parse(request.body);

    const client = new LMStudioClient({
      baseUrl: process.env.LM_STUDIO_BASE_URL ?? "http://127.0.0.1:1234/v1",
      apiKey: process.env.LM_STUDIO_API_KEY ?? "lm-studio",
      model: process.env.LM_STUDIO_MODEL ?? "qwen3.6-35b-a3b"
    });

    const fileContents = parsed.entryFile ? await readFileTool(parsed.entryFile) : undefined;
    const classification = classifyTask(parsed.task);
    const promptShape = buildPromptShape(parsed.task);

    const plan = await createPlan({
      task: promptShape.rewrittenTask,
      repoPath: parsed.repoPath,
      fileContents,
      entryFile: parsed.entryFile,
      client
    });

    const fakePatch = parsed.entryFile
      ? {
          filePath: parsed.entryFile,
          beforeSnippet: fileContents?.slice(0, 300) ?? "",
          afterSnippet: "// patch preview placeholder",
          rationale: "Initial placeholder patch preview.",
          confidence: 0.3
        }
      : null;

    return reply.send({ classification, promptShape, plan, patchPreview: fakePatch });
  });
}
