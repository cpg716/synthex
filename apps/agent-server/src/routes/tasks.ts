import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { createPlan } from "@synthex/planner";
import { executePlan, generatePatchPreview } from "@synthex/executor";
import { readFileTool } from "@synthex/tools";
import { LMStudioClient } from "@synthex/lmstudio";
import {
  buildAutonomyHints,
  buildPromptShape,
  chooseRetryStrategy,
  decidePatchEscalation,
  classifyTask
  ,
  recommendRefinement
} from "@synthex/control-model";
import type {
  ControlModelAutonomyHints,
  ControlModelDecisionSummary,
  ControlModelRefinementDecision,
  PatchPreview,
  WorkflowKind
} from "@synthex/shared";
import {
  createOrContinueSession,
  recordPlanResult
} from "../services/session-service.js";
import { buildVerificationAwareRefinementInput } from "../services/refinement-inputs.js";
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

const MAX_REFINEMENT_PASSES = 1;

function isPatchPreviewWeak(patchPreview: PatchPreview | null): boolean {
  if (!patchPreview) {
    return true;
  }

  const filePatches = patchPreview.filePatches?.length ? patchPreview.filePatches : [patchPreview];

  if (patchPreview.confidence < 0.72) {
    return true;
  }

  if (filePatches.every((entry) => entry.beforeSnippet === entry.afterSnippet)) {
    return true;
  }

  return filePatches.some((entry) => /failed|fallback|unchanged/i.test(entry.rationale));
}

function deriveRefinementReason(patchPreview: PatchPreview | null): ControlModelRefinementDecision["reasonKind"] {
  if (!patchPreview) {
    return "parsing_instability";
  }

  const filePatches = patchPreview.filePatches?.length ? patchPreview.filePatches : [patchPreview];
  if (filePatches.every((entry) => entry.beforeSnippet === entry.afterSnippet) || filePatches.some((entry) => /failed|fallback/i.test(entry.rationale))) {
    return "parsing_instability";
  }

  return "weak_patch_preview";
}

function applyRefinementToAutonomyHints(
  autonomyHints: ControlModelAutonomyHints,
  refinementDecision: ControlModelRefinementDecision | null
): ControlModelAutonomyHints {
  if (!refinementDecision) {
    return autonomyHints;
  }

  const preferRepoIntelligence = refinementDecision.toolPreference === "prefer_repo_intel"
    ? true
    : refinementDecision.toolPreference === "prefer_grep"
      ? false
      : autonomyHints.preferRepoIntelligence;
  const preferGrep = refinementDecision.toolPreference === "prefer_grep"
    ? true
    : refinementDecision.toolPreference === "prefer_repo_intel"
      ? false
      : autonomyHints.preferGrep;
  const previewPreference = refinementDecision.strategy === "remain_preview_only"
    ? "preview_first"
    : autonomyHints.previewPreference;

  return {
    ...autonomyHints,
    previewPreference,
    preferRepoIntelligence,
    preferGrep,
    stopAfterPreview: previewPreference === "preview_first",
    summary: refinementDecision.attempted
      ? `${autonomyHints.summary} Refinement pass used ${refinementDecision.contextMode} context.`
      : autonomyHints.summary
  };
}

function buildRefinementTask(
  task: string,
  refinementDecision: ControlModelRefinementDecision | null,
  targetedRefinement: ControlModelDecisionSummary["targetedRefinement"] | null
): string {
  if (!refinementDecision?.shouldAttemptRefinement) {
    return task;
  }

  return [
    task,
    "",
    "Refinement guidance:",
    `- Strategy: ${refinementDecision.strategy}`,
    `- Context mode: ${refinementDecision.contextMode}`,
    refinementDecision.toolPreference === "prefer_repo_intel"
      ? "- Prefer repo intelligence over grep when context conflicts."
      : refinementDecision.toolPreference === "prefer_grep"
        ? "- Prefer grep evidence over repo-intelligence summaries when context conflicts."
        : "- Keep the existing tool preference balance.",
    `- Next step: ${refinementDecision.nextStep}`,
    ...(targetedRefinement
      ? [
          "- Targeted evidence:",
          `  ${targetedRefinement.refinementInputSummary}`,
          ...targetedRefinement.selectedEvidence.map((item) => `  - ${item.kind}: ${item.summary}`),
          targetedRefinement.implicatedFiles.length > 0
            ? `  - Implicated files: ${targetedRefinement.implicatedFiles.join(", ")}`
            : "  - No implicated files selected.",
          `  - Localization: ${targetedRefinement.localizationSummary}`,
          ...targetedRefinement.localizedTargets.map((item) =>
            `  - Target: ${item.filePath}:${item.startLine ?? "?"}-${item.endLine ?? item.startLine ?? "?"}${item.approximate ? " (approx)" : ""} :: ${item.summary}`
          )
        ]
      : [])
  ].join("\n");
}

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
    const classification = classifyTask({
      task: parsed.task,
      entryFile: parsed.entryFile,
      hasBrowserVerification: Boolean(parsed.browserVerification?.url),
      hasVerificationCommand: Boolean(parsed.verificationCommand?.trim())
    });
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
    const autonomyHints = buildAutonomyHints({
      task: parsed.task,
      workflow: workflowProfile.name,
      hasVerificationCommand: Boolean(parsed.verificationCommand?.trim()),
      hasBrowserVerification: Boolean(parsed.browserVerification?.url)
    });
    const promptShape = buildPromptShape({
      task: parsed.task,
      workflow: workflowProfile.name,
      entryFile: parsed.entryFile,
      preferRepoIntelligence: autonomyHints.preferRepoIntelligence,
      preferGrep: autonomyHints.preferGrep
    });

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
          const initialDecisions = [
            {
              stage: "task_classification" as const,
              selectedWorkflow: effectiveClassification.workflow,
              summary: effectiveClassification.rationale,
              rationale: [effectiveClassification.rationale]
            },
            {
              stage: "prompt_shape" as const,
              selectedWorkflow: workflowProfile.name,
              summary: `Prompt shaped with ${promptShape.suggestedTools.join(", ")}.`,
              rationale: promptShape.constraints
            },
            {
              stage: "workflow_autonomy" as const,
              selectedWorkflow: workflowProfile.name,
              summary: autonomyHints.summary,
              rationale: autonomyHints.rationale
            }
          ];

          const runExecutionPass = async (input: {
            passIndex: number;
            refinedTask: string;
            autonomy: ControlModelAutonomyHints;
            refinementDecision: ControlModelRefinementDecision | null;
            targetedRefinement: ControlModelDecisionSummary["targetedRefinement"] | null;
          }) => {
            const execution = await executePlan({
              traceId: input.passIndex === 0 ? traceId : `${traceId}-refine-${input.passIndex}`,
              sessionId: session.id,
              task: input.refinedTask,
              repoPath: parsed.repoPath,
              entryFile,
              entryFileContents: fileContents,
              plan,
              governor: session.governor,
              limits: workflowProfile.executionBudget,
              controlModel: {
                workflow: workflowProfile.name,
                autonomyHints: input.autonomy,
                refinementDecision: input.refinementDecision,
                targetedRefinement: input.targetedRefinement,
                initialDecisions
              }
            });
            const patchDecision = session.governor.evaluateAction({
              traceId: execution.executionTrace.traceId,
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
              task: input.refinedTask,
              entryFile,
              fileContents,
              plan,
              repoIntelligenceContext: execution.repoIntelligenceContext,
              languageHintContext: execution.languageHintContext,
              grepContext: execution.grepContext,
              additionalFileContext: execution.additionalFileContext,
              contextSources: execution.contextSources,
              targetedRefinementContext: input.targetedRefinement
                ? [
                    input.targetedRefinement.refinementInputSummary,
                    input.targetedRefinement.localizationSummary,
                    ...input.targetedRefinement.selectedEvidence.map((item) => `${item.kind}: ${item.summary}`),
                    ...input.targetedRefinement.selectedSnippets.map((item) =>
                      `${item.filePath}:${item.startLine ?? "?"}-${item.endLine ?? item.startLine ?? "?"}${item.approximate ? " (approx)" : ""}\n${item.snippet}`
                    ),
                    `Refinement focus: ${input.targetedRefinement.refinementContextSummary}`
                  ].join("\n")
                : undefined,
              client
            });

            return { execution, patchPreview };
          };

          let refinedAutonomyHints = autonomyHints;
          let refinementDecision: ControlModelRefinementDecision | null = null;
          let targetedRefinement: ControlModelDecisionSummary["targetedRefinement"] | null = null;
          let refinementAttempted = false;
          let executionResult = await runExecutionPass({
            passIndex: 0,
            refinedTask: promptShape.rewrittenTask,
            autonomy: refinedAutonomyHints,
            refinementDecision: null,
            targetedRefinement: null
          });

          let escalationDecision = decidePatchEscalation({
            workflow: workflowProfile.name,
            applyMode: workflowProfile.applyMode,
            patchConfidence: executionResult.patchPreview.confidence,
            refinementDecision: null
          });

          if (isPatchPreviewWeak(executionResult.patchPreview) && MAX_REFINEMENT_PASSES > 0) {
            refinementDecision = recommendRefinement({
              workflow: workflowProfile.name,
              reasonKind: deriveRefinementReason(executionResult.patchPreview),
              autonomyHints,
              escalationDecision,
              hasExistingRefinementPass: false
            });

            if (refinementDecision.shouldAttemptRefinement) {
              refinementAttempted = true;
              refinementDecision = {
                ...refinementDecision,
                attempted: true
              };
              targetedRefinement = await buildVerificationAwareRefinementInput({
                workflow: workflowProfile.name,
                repoPath: parsed.repoPath,
                entryFile,
                reasonKind: refinementDecision.reasonKind,
                executionTrace: executionResult.execution.executionTrace,
                contextTrace: executionResult.execution.contextTrace,
                timeline: session.timeline,
                attempts: session.attempts,
                toolGovernorAudit: session.governor.getAuditRecords(),
                patchPreview: executionResult.patchPreview
              });
              refinedAutonomyHints = applyRefinementToAutonomyHints(autonomyHints, refinementDecision);
              executionResult = await runExecutionPass({
                passIndex: 1,
                refinedTask: buildRefinementTask(promptShape.rewrittenTask, refinementDecision, targetedRefinement),
                autonomy: refinedAutonomyHints,
                refinementDecision,
                targetedRefinement
              });
            }
          }

          escalationDecision = decidePatchEscalation({
            workflow: workflowProfile.name,
            applyMode: workflowProfile.applyMode,
            patchConfidence: executionResult.patchPreview.confidence,
            refinementDecision
          });

          const retryStrategy = chooseRetryStrategy({
            workflow: workflowProfile.name,
            reasonKind: workflowProfile.applyMode === "preview_only"
              ? "preview_only_stop"
              : escalationDecision.decision === "require_stronger_evidence" || isPatchPreviewWeak(executionResult.patchPreview)
                ? "weak_patch_proposal"
                : "completed",
            autonomyHints: refinedAutonomyHints
          });
          const controlModel: ControlModelDecisionSummary = {
            selectedWorkflow: workflowProfile.name,
            classification: effectiveClassification,
            promptShape,
            contextPruning: executionResult.execution.contextTrace.contextPruning,
            autonomyHints: refinedAutonomyHints,
            retryStrategy,
            refinementDecision,
            escalationDecision,
            targetedRefinement
          };

          const persisted = recordPlanResult(session.id, {
            classification: effectiveClassification,
            controlModel,
            workflowProfileOverride: parsed.workflowProfile,
            promptShape,
            plan,
            patchPreview: executionResult.patchPreview,
            verificationResult: null,
            browserVerificationResult: null,
            executionTrace: executionResult.execution.executionTrace,
            contextTrace: {
              ...executionResult.execution.contextTrace,
              refinementDecision,
              escalationDecision,
              targetedRefinement
            },
            toolGovernorAudit: session.governor.getAuditRecords()
          });

          return {
            patchPreview: executionResult.patchPreview,
            verificationResult: null,
            browserVerificationResult: null,
            unifiedVerification: persisted.session.latestResult?.unifiedVerification ?? buildUnifiedVerificationResult({
              policyDecision: verificationPolicy,
              terminalVerification: null,
              browserVerification: null
            }),
            executionTrace: executionResult.execution.executionTrace,
            contextTrace: {
              ...executionResult.execution.contextTrace,
              refinementDecision,
              escalationDecision,
              targetedRefinement
            },
            toolGovernorAudit: session.governor.getAuditRecords(),
            pendingApproval: persisted.createdApproval,
            sessionStatus: persisted.session.status,
            workflowProfile: persisted.session.latestResult?.workflowProfile ?? workflowProfile,
            verificationPolicy,
            classification: effectiveClassification,
            controlModel: persisted.session.latestResult?.controlModel ?? controlModel,
            patchApplyResult: persisted.session.latestResult?.patchApplyResult ?? null,
            remediation: persisted.session.latestResult?.remediation ?? null,
            remediationSummary: persisted.session.latestResult?.remediation?.summary ?? null,
            remediationFiles: persisted.session.latestResult?.remediation?.remediationFiles ?? [],
            rePreviewAvailable: persisted.session.latestResult?.remediation?.rePreviewAvailable ?? false,
            rePreviewResult: persisted.session.latestResult?.rePreviewResult ?? null,
            targetedRefinement: (persisted.session.latestResult?.controlModel ?? controlModel).targetedRefinement ?? null,
            refinementAttempted,
            refinementInputSummary: (persisted.session.latestResult?.controlModel ?? controlModel).targetedRefinement?.refinementInputSummary ?? null,
            selectedEvidence: (persisted.session.latestResult?.controlModel ?? controlModel).targetedRefinement?.selectedEvidence ?? [],
            implicatedFiles: (persisted.session.latestResult?.controlModel ?? controlModel).targetedRefinement?.implicatedFiles ?? [],
            localizedTargets: (persisted.session.latestResult?.controlModel ?? controlModel).targetedRefinement?.localizedTargets ?? [],
            selectedSnippets: (persisted.session.latestResult?.controlModel ?? controlModel).targetedRefinement?.selectedSnippets ?? [],
            selectedRanges: (persisted.session.latestResult?.controlModel ?? controlModel).targetedRefinement?.selectedRanges ?? [],
            evidenceToSnippetLinks: (persisted.session.latestResult?.controlModel ?? controlModel).targetedRefinement?.evidenceToSnippetLinks ?? [],
            selectedVerificationSignals: (persisted.session.latestResult?.controlModel ?? controlModel).targetedRefinement?.selectedVerificationSignals ?? [],
            localizationSummary: (persisted.session.latestResult?.controlModel ?? controlModel).targetedRefinement?.localizationSummary ?? null,
            refinementContextSummary: (persisted.session.latestResult?.controlModel ?? controlModel).targetedRefinement?.refinementContextSummary ?? null,
            recentHistory: persisted.session.latestResult?.recentHistory ?? {
              timeline: [],
              attempts: []
            }
          };
        })()
      : (() => {
          const controlModel: ControlModelDecisionSummary = {
            selectedWorkflow: workflowProfile.name,
            classification: effectiveClassification,
            promptShape,
            contextPruning: null,
            autonomyHints,
            retryStrategy: chooseRetryStrategy({
              workflow: workflowProfile.name,
              reasonKind: "insufficient_context",
              autonomyHints
            }),
            refinementDecision: recommendRefinement({
              workflow: workflowProfile.name,
              reasonKind: "none"
            }),
            escalationDecision: decidePatchEscalation({
              workflow: workflowProfile.name,
              applyMode: workflowProfile.applyMode,
              patchConfidence: null
            }),
            targetedRefinement: null
          };
          return {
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
            controlModel,
            patchApplyResult: null,
            remediation: null,
            remediationSummary: null,
            remediationFiles: [],
            rePreviewAvailable: false,
            rePreviewResult: null,
            targetedRefinement: null,
            refinementAttempted: false,
            refinementInputSummary: null,
            selectedEvidence: [],
            implicatedFiles: [],
            localizedTargets: [],
            selectedSnippets: [],
            selectedRanges: [],
            evidenceToSnippetLinks: [],
            selectedVerificationSignals: [],
            localizationSummary: null,
            refinementContextSummary: null,
            recentHistory: {
              timeline: [],
              attempts: []
            }
          };
        })();

    return reply.send({
      sessionId: session.id,
      sessionStatus: patchPreview.sessionStatus,
      classification: patchPreview.classification,
      workflowProfile: patchPreview.workflowProfile,
      verificationPolicy: patchPreview.verificationPolicy,
      promptShape,
      targetedRefinement: patchPreview.targetedRefinement ?? null,
      controlModel: patchPreview.controlModel,
      patchApplyResult: patchPreview.patchApplyResult ?? null,
      remediation: patchPreview.remediation ?? null,
      remediationSummary: patchPreview.remediationSummary ?? null,
      remediationFiles: patchPreview.remediationFiles ?? [],
      rePreviewAvailable: patchPreview.rePreviewAvailable ?? false,
      rePreviewResult: patchPreview.rePreviewResult ?? null,
      refinementDecision: patchPreview.controlModel?.refinementDecision ?? null,
      escalationDecision: patchPreview.controlModel?.escalationDecision ?? null,
      refinementInputSummary: patchPreview.refinementInputSummary ?? null,
      selectedEvidence: patchPreview.selectedEvidence ?? [],
      implicatedFiles: patchPreview.implicatedFiles ?? [],
      localizedTargets: patchPreview.localizedTargets ?? [],
      selectedSnippets: patchPreview.selectedSnippets ?? [],
      selectedRanges: patchPreview.selectedRanges ?? [],
      evidenceToSnippetLinks: patchPreview.evidenceToSnippetLinks ?? [],
      selectedVerificationSignals: patchPreview.selectedVerificationSignals ?? [],
      localizationSummary: patchPreview.localizationSummary ?? null,
      refinementContextSummary: patchPreview.refinementContextSummary ?? null,
      refinementAttempted: patchPreview.refinementAttempted ?? false,
      moreActionBlocked: patchPreview.controlModel?.escalationDecision?.blocked ?? false,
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
