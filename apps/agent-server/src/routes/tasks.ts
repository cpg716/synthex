import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { createPlan } from "@local-cursor/planner";
import { executePlan, generatePatchPreview } from "@local-cursor/executor";
import { readFileTool } from "@local-cursor/tools";
import { LMStudioClient } from "@local-cursor/lmstudio";
import { classifyTask, buildPromptShape } from "@local-cursor/control-model";
import { ToolGovernor } from "@local-cursor/tool-governor";

const requestSchema = z.object({
  repoPath: z.string().min(1),
  task: z.string().min(1),
  entryFile: z.string().optional()
});

export async function registerTaskRoutes(app: FastifyInstance): Promise<void> {
  app.post("/tasks/plan", async (request, reply) => {
    const parsed = requestSchema.parse(request.body);
    const traceId = `trace-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const sessionId = `session-${parsed.repoPath}`;
    const governor = new ToolGovernor();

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

    const entryFile = parsed.entryFile;
    const patchPreview = entryFile && fileContents
      ? await (async () => {
          const execution = await executePlan({
            traceId,
            sessionId,
            task: promptShape.rewrittenTask,
            repoPath: parsed.repoPath,
            entryFile,
            entryFileContents: fileContents,
            plan,
            governor
          });

          const patchDecision = governor.evaluateAction({
            traceId,
            sessionId,
            action: "patch_preview_generation"
          });
          execution.executionTrace.toolDecisions.push({
            traceId: patchDecision.traceId,
            action: patchDecision.action,
            risk: patchDecision.risk,
            result: patchDecision.result,
            reason: patchDecision.reason
          });

          const patchPreview = patchDecision.result === "auto-approved"
            ? await generatePatchPreview({
                task: promptShape.rewrittenTask,
                entryFile,
                fileContents,
                plan,
                repoIntelligenceContext: execution.repoIntelligenceContext,
                languageHintContext: execution.languageHintContext,
                grepContext: execution.grepContext,
                additionalFileContext: execution.additionalFileContext,
                contextSources: execution.contextSources,
                client
              })
            : {
                filePath: entryFile,
                beforeSnippet: fileContents.slice(0, 320),
                afterSnippet: fileContents.slice(0, 320),
                rationale: "Patch preview generation blocked by tool-governor policy.",
                confidence: 0.1,
                diffMetadata: {
                  beforeLength: fileContents.slice(0, 320).length,
                  afterLength: fileContents.slice(0, 320).length,
                  beforeLines: fileContents.slice(0, 320).split("\n").length,
                  afterLines: fileContents.slice(0, 320).split("\n").length,
                  lineDelta: 0
                }
              };

          return {
            patchPreview,
            executionTrace: execution.executionTrace,
            contextTrace: execution.contextTrace,
            toolGovernorAudit: governor.getAuditRecords()
          };
        })()
      : {
          patchPreview: null,
          executionTrace: null,
          contextTrace: null,
          toolGovernorAudit: governor.getAuditRecords()
        };

    return reply.send({
      classification,
      promptShape,
      plan,
      patchPreview: patchPreview.patchPreview,
      executionTrace: patchPreview.executionTrace,
      contextTrace: patchPreview.contextTrace,
      toolGovernorAudit: patchPreview.toolGovernorAudit
    });
  });
}
