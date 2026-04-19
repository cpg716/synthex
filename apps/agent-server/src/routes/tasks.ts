import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { createPlan } from "@synthex/planner";
import { executePlan, generatePatchPreview } from "@synthex/executor";
import { readFileTool } from "@synthex/tools";
import { LMStudioClient } from "@synthex/lmstudio";
import { classifyTask, buildPromptShape } from "@synthex/control-model";
import type { WorkflowKind } from "@synthex/shared";
import {
  createOrContinueSession,
  recordPlanResult
} from "../services/session-service.js";
import { resolveVerificationPolicy, resolveWorkflowProfile } from "../services/workflow-policy.js";
import { buildUnifiedVerificationResult } from "../services/verification-policy.js";

const requestSchema = z.object({
  sessionId: z.string().optional(),
  repoPath: z.string().min(1),
  task: z.string().min(1),
  workflowProfile: z.enum(["investigation", "bugfix", "refactor", "feature", "test_fix", "review"]).optional(),
  entryFile: z.string().optional(),
  verificationCommand: z.string().min(1).max(500).optional(),
  browserVerification: z.object({
    url: z.string().min(1).max(2048),
    timeoutMs: z.number().int().positive().max(60_000).optional(),
    maxContentChars: z.number().int().positive().max(100_000).optional()
  }).optional()
});

export async function registerTaskRoutes(app: FastifyInstance): Promise<void> {
  app.post("/tasks/plan", async (request, reply) => {
    const parsed = requestSchema.parse(request.body);
    const traceId = `trace-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const session = createOrContinueSession({
      sessionId: parsed.sessionId,
      repoPath: parsed.repoPath,
      task: parsed.task,
      workflowProfile: parsed.workflowProfile,
      entryFile: parsed.entryFile,
      verificationCommand: parsed.verificationCommand,
      browserVerification: parsed.browserVerification
    });

    const client = new LMStudioClient({
      baseUrl: process.env.LM_STUDIO_BASE_URL ?? "http://127.0.0.1:1234/v1",
      apiKey: process.env.LM_STUDIO_API_KEY ?? "lm-studio",
      model: process.env.LM_STUDIO_MODEL ?? "qwen3.6-35b-a3b"
    });

    const fileContents = parsed.entryFile ? await readFileTool(parsed.entryFile) : undefined;
    const classification = classifyTask(parsed.task);
    const effectiveClassification = {
      ...classification,
      workflow: (parsed.workflowProfile ?? classification.workflow) as WorkflowKind,
      rationale: parsed.workflowProfile && parsed.workflowProfile !== classification.workflow
        ? `${classification.rationale} Workflow override applied: ${parsed.workflowProfile}.`
        : classification.rationale
    };
    const workflowProfile = resolveWorkflowProfile({
      classification: effectiveClassification,
      workflowOverride: parsed.workflowProfile
    });
    const verificationPolicy = resolveVerificationPolicy({
      profile: workflowProfile,
      task: parsed.task,
      verificationCommand: parsed.verificationCommand,
      browserVerification: parsed.browserVerification
    });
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
            sessionId: session.id,
            task: promptShape.rewrittenTask,
            repoPath: parsed.repoPath,
            entryFile,
            entryFileContents: fileContents,
            plan,
            governor: session.governor,
            limits: workflowProfile.executionBudget
          });
          const patchDecision = session.governor.evaluateAction({
            traceId,
            sessionId: session.id,
            action: "patch_preview_generation"
          });
          execution.executionTrace.toolDecisions.push({
            traceId: patchDecision.traceId,
            action: patchDecision.action,
            risk: patchDecision.risk,
            result: patchDecision.result,
            reason: patchDecision.reason
          });

          const patchPreview = await generatePatchPreview({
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
          });

          const persisted = recordPlanResult(session.id, {
            classification: effectiveClassification,
            workflowProfileOverride: parsed.workflowProfile,
            promptShape,
            plan,
            patchPreview,
            verificationResult: null,
            browserVerificationResult: null,
            executionTrace: execution.executionTrace,
            contextTrace: execution.contextTrace,
            toolGovernorAudit: session.governor.getAuditRecords()
          });

          return {
            patchPreview,
            verificationResult: null,
            browserVerificationResult: null,
            unifiedVerification: persisted.session.latestResult?.unifiedVerification ?? buildUnifiedVerificationResult({
              policyDecision: verificationPolicy,
              terminalVerification: null,
              browserVerification: null
            }),
            executionTrace: execution.executionTrace,
            contextTrace: execution.contextTrace,
            toolGovernorAudit: session.governor.getAuditRecords(),
            pendingApproval: persisted.createdApproval,
            sessionStatus: persisted.session.status,
            workflowProfile: persisted.session.latestResult?.workflowProfile ?? workflowProfile,
            verificationPolicy,
            classification: effectiveClassification,
            recentHistory: persisted.session.latestResult?.recentHistory ?? {
              timeline: [],
              attempts: []
            }
          };
        })()
      : {
          patchPreview: null,
          verificationResult: null,
          browserVerificationResult: null,
          unifiedVerification: buildUnifiedVerificationResult({
            policyDecision: verificationPolicy,
            terminalVerification: null,
            browserVerification: null
          }),
          executionTrace: null,
          contextTrace: null,
          toolGovernorAudit: session.governor.getAuditRecords(),
          pendingApproval: null,
          sessionStatus: session.status,
          workflowProfile,
          verificationPolicy,
          classification: effectiveClassification,
          recentHistory: {
            timeline: [],
            attempts: []
          }
        };

    return reply.send({
      sessionId: session.id,
      sessionStatus: patchPreview.sessionStatus,
      classification: patchPreview.classification,
      workflowProfile: patchPreview.workflowProfile,
      verificationPolicy: patchPreview.verificationPolicy,
      promptShape,
      plan,
      patchPreview: patchPreview.patchPreview,
      verificationResult: patchPreview.verificationResult,
      browserVerificationResult: patchPreview.browserVerificationResult,
      unifiedVerification: patchPreview.unifiedVerification,
      executionTrace: patchPreview.executionTrace,
      contextTrace: patchPreview.contextTrace,
      toolGovernorAudit: patchPreview.toolGovernorAudit,
      pendingApproval: patchPreview.pendingApproval,
      recentHistory: patchPreview.recentHistory
    });
  });
}
