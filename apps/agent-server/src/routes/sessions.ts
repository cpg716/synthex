import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { promises as fs } from "node:fs";
import { generatePatchPreview } from "@synthex/executor";
import { LMStudioClient } from "@synthex/lmstudio";
import {
  applyRemediationFile,
  createOrContinueSession,
  decideApproval,
  getSession,
  getSessionAttempts,
  getSessionHistory,
  getLatestSessionForRepoPath,
  getLatestSessionResultSnapshot,
  getSessionStoreDiagnostics,
  getSessionTimeline,
  listPendingApprovals,
  recordRePreviewResult,
  requestRemediationApproval,
  resumeSession
} from "../services/session-service.js";

type SessionResultResponse = NonNullable<NonNullable<ReturnType<typeof getLatestSessionResultSnapshot>>["latestResult"]>;

const createSessionSchema = z.object({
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

const decisionSchema = z.object({
  decision: z.enum(["approve", "deny", "cancel"])
});

const resumeSchema = z.object({
  verificationCommand: z.string().min(1).max(500).optional(),
  browserVerification: z.object({
    url: z.string().min(1).max(2048),
    timeoutMs: z.number().int().positive().max(60_000).optional(),
    maxContentChars: z.number().int().positive().max(100_000).optional()
  }).optional()
});

const remediationFileSchema = z.object({
  filePath: z.string().min(1)
});

function createModelClient(): LMStudioClient {
  return new LMStudioClient({
    baseUrl: process.env.LM_STUDIO_BASE_URL ?? "http://127.0.0.1:1234/v1",
    apiKey: process.env.LM_STUDIO_API_KEY ?? "lm-studio",
    model: process.env.LM_STUDIO_MODEL ?? "qwen3.6-35b-a3b"
  });
}

function flattenLatestResult(latestResult: SessionResultResponse | null) {
  return latestResult
    ? {
        ...latestResult,
        patchApplyResult: latestResult.patchApplyResult ?? null,
        remediation: latestResult.remediation ?? null,
        remediationSummary: latestResult.remediation?.summary ?? null,
        remediationFiles: latestResult.remediation?.remediationFiles ?? [],
        rePreviewAvailable: latestResult.remediation?.rePreviewAvailable ?? false,
        rePreviewResult: latestResult.rePreviewResult ?? null,
        targetedRefinement: latestResult.controlModel?.targetedRefinement ?? null,
        refinementDecision: latestResult.controlModel?.refinementDecision ?? null,
        escalationDecision: latestResult.controlModel?.escalationDecision ?? null,
        refinementInputSummary: latestResult.controlModel?.targetedRefinement?.refinementInputSummary ?? null,
        selectedEvidence: latestResult.controlModel?.targetedRefinement?.selectedEvidence ?? [],
        implicatedFiles: latestResult.controlModel?.targetedRefinement?.implicatedFiles ?? [],
        localizedTargets: latestResult.controlModel?.targetedRefinement?.localizedTargets ?? [],
        selectedSnippets: latestResult.controlModel?.targetedRefinement?.selectedSnippets ?? [],
        selectedRanges: latestResult.controlModel?.targetedRefinement?.selectedRanges ?? [],
        evidenceToSnippetLinks: latestResult.controlModel?.targetedRefinement?.evidenceToSnippetLinks ?? [],
        selectedVerificationSignals: latestResult.controlModel?.targetedRefinement?.selectedVerificationSignals ?? [],
        localizationSummary: latestResult.controlModel?.targetedRefinement?.localizationSummary ?? null,
        refinementContextSummary: latestResult.controlModel?.targetedRefinement?.refinementContextSummary ?? null,
        refinementAttempted: latestResult.controlModel?.refinementDecision?.attempted ?? false,
        moreActionBlocked: latestResult.controlModel?.escalationDecision?.blocked ?? false
      }
    : null;
}

function restrictPatchPreviewToFiles(
  patchPreview: SessionResultResponse["patchPreview"],
  allowedFilePaths: string[]
) {
  if (!patchPreview) {
    return null;
  }

  const allowed = new Set(allowedFilePaths);
  const entries = (patchPreview.filePatches?.length ? patchPreview.filePatches : [patchPreview])
    .filter((entry) => allowed.has(entry.filePath))
    .slice(0, allowedFilePaths.length);

  if (entries.length === 0) {
    return null;
  }

  const primary = entries[0]!;
  return {
    ...primary,
    summary: patchPreview.summary ?? `Prepared ${entries.length} focused file patches.`,
    fileCount: entries.length,
    totalLineDelta: entries.reduce((total, entry) => total + (entry.diffMetadata?.lineDelta ?? 0), 0),
    filePatches: entries
  };
}

export async function registerSessionRoutes(app: FastifyInstance): Promise<void> {
  app.post("/sessions", async (request, reply) => {
    const parsed = createSessionSchema.parse(request.body);
    const session = createOrContinueSession(parsed);
    return reply.send({
      sessionId: session.id,
      status: session.status,
      pendingApprovals: listPendingApprovals(session.id)
    });
  });

  app.get("/sessions/latest", async (request, reply) => {
    const query = z.object({ repoPath: z.string().min(1) }).parse(request.query);
    const session = getLatestSessionForRepoPath(query.repoPath);
    if (!session) {
      return reply.status(404).send({ error: "Session not found for repoPath" });
    }
    const latestResult = flattenLatestResult(session.latestResult);
    return reply.send({
      sessionId: session.id,
      status: session.status,
      workflowProfile: session.latestResult?.workflowProfile ?? null,
      controlModel: session.latestResult?.controlModel ?? null,
      patchApplyResult: session.latestResult?.patchApplyResult ?? null,
      remediation: session.latestResult?.remediation ?? null,
      remediationSummary: session.latestResult?.remediation?.summary ?? null,
      remediationFiles: session.latestResult?.remediation?.remediationFiles ?? [],
      rePreviewAvailable: session.latestResult?.remediation?.rePreviewAvailable ?? false,
      rePreviewResult: session.latestResult?.rePreviewResult ?? null,
      targetedRefinement: session.latestResult?.controlModel?.targetedRefinement ?? null,
      refinementDecision: session.latestResult?.controlModel?.refinementDecision ?? null,
      escalationDecision: session.latestResult?.controlModel?.escalationDecision ?? null,
      refinementInputSummary: session.latestResult?.controlModel?.targetedRefinement?.refinementInputSummary ?? null,
      selectedEvidence: session.latestResult?.controlModel?.targetedRefinement?.selectedEvidence ?? [],
      implicatedFiles: session.latestResult?.controlModel?.targetedRefinement?.implicatedFiles ?? [],
      localizedTargets: session.latestResult?.controlModel?.targetedRefinement?.localizedTargets ?? [],
      selectedSnippets: session.latestResult?.controlModel?.targetedRefinement?.selectedSnippets ?? [],
      selectedRanges: session.latestResult?.controlModel?.targetedRefinement?.selectedRanges ?? [],
      evidenceToSnippetLinks: session.latestResult?.controlModel?.targetedRefinement?.evidenceToSnippetLinks ?? [],
      selectedVerificationSignals: session.latestResult?.controlModel?.targetedRefinement?.selectedVerificationSignals ?? [],
      localizationSummary: session.latestResult?.controlModel?.targetedRefinement?.localizationSummary ?? null,
      refinementContextSummary: session.latestResult?.controlModel?.targetedRefinement?.refinementContextSummary ?? null,
      refinementAttempted: session.latestResult?.controlModel?.refinementDecision?.attempted ?? false,
      moreActionBlocked: session.latestResult?.controlModel?.escalationDecision?.blocked ?? false,
      unifiedVerification: session.latestResult?.unifiedVerification ?? null,
      latestResult,
      pendingApprovals: listPendingApprovals(session.id),
      recentHistory: session.latestResult?.recentHistory ?? {
        timeline: [],
        attempts: []
      }
    });
  });

  app.get("/sessions/:sessionId/approvals", async (request, reply) => {
    const params = z.object({ sessionId: z.string().min(1) }).parse(request.params);
    const session = getSession(params.sessionId);
    if (!session) {
      return reply.status(404).send({ error: "Session not found" });
    }
    return reply.send({
      sessionId: session.id,
      status: session.status,
      pendingApprovals: listPendingApprovals(session.id)
    });
  });

  app.get("/sessions/:sessionId/result", async (request, reply) => {
    const params = z.object({ sessionId: z.string().min(1) }).parse(request.params);
    const result = getLatestSessionResultSnapshot(params.sessionId);
    if (!result) {
      return reply.status(404).send({ error: "Session not found" });
    }
    return reply.send(result);
  });

  app.get("/sessions/:sessionId/timeline", async (request, reply) => {
    const params = z.object({ sessionId: z.string().min(1) }).parse(request.params);
    const session = getSession(params.sessionId);
    if (!session) {
      return reply.status(404).send({ error: "Session not found" });
    }
    return reply.send({
      sessionId: session.id,
      status: session.status,
      timeline: getSessionTimeline(session.id)
    });
  });

  app.get("/sessions/:sessionId/attempts", async (request, reply) => {
    const params = z.object({ sessionId: z.string().min(1) }).parse(request.params);
    const session = getSession(params.sessionId);
    if (!session) {
      return reply.status(404).send({ error: "Session not found" });
    }
    return reply.send({
      sessionId: session.id,
      status: session.status,
      attempts: getSessionAttempts(session.id)
    });
  });

  app.get("/sessions/:sessionId/history", async (request, reply) => {
    const params = z.object({ sessionId: z.string().min(1) }).parse(request.params);
    const history = getSessionHistory(params.sessionId);
    if (!history) {
      return reply.status(404).send({ error: "Session not found" });
    }
    return reply.send(history);
  });

  app.post("/sessions/:sessionId/approvals/:approvalId", async (request, reply) => {
    const params = z.object({
      sessionId: z.string().min(1),
      approvalId: z.string().min(1)
    }).parse(request.params);
    const body = decisionSchema.parse(request.body);

    try {
      const approval = await decideApproval(params.sessionId, params.approvalId, body.decision);
      const session = getSession(params.sessionId);
      return reply.send({
        sessionId: params.sessionId,
        status: session?.status ?? "unknown",
        approval
      });
    } catch (error) {
      return reply.status(404).send({
        error: error instanceof Error ? error.message : "Approval not found"
      });
    }
  });

  app.post("/sessions/:sessionId/resume", async (request, reply) => {
    const params = z.object({ sessionId: z.string().min(1) }).parse(request.params);
    const body = resumeSchema.parse(request.body ?? {});
    try {
      const resumed = await resumeSession(params.sessionId, {
        verificationCommand: body.verificationCommand,
        browserVerification: body.browserVerification
      });
      const latestResult = flattenLatestResult(resumed.session.latestResult);
      return reply.send({
        sessionId: resumed.session.id,
        status: resumed.session.status,
        applied: resumed.applied,
        message: resumed.message,
        verificationResult: resumed.verificationResult,
        browserVerificationResult: resumed.browserVerificationResult,
        unifiedVerification: resumed.unifiedVerification,
        workflowProfile: resumed.session.latestResult?.workflowProfile ?? null,
        controlModel: resumed.session.latestResult?.controlModel ?? null,
        patchApplyResult: resumed.session.latestResult?.patchApplyResult ?? null,
        remediation: resumed.session.latestResult?.remediation ?? null,
        remediationSummary: resumed.session.latestResult?.remediation?.summary ?? null,
        remediationFiles: resumed.session.latestResult?.remediation?.remediationFiles ?? [],
        rePreviewAvailable: resumed.session.latestResult?.remediation?.rePreviewAvailable ?? false,
        rePreviewResult: resumed.session.latestResult?.rePreviewResult ?? null,
        targetedRefinement: resumed.session.latestResult?.controlModel?.targetedRefinement ?? null,
        refinementDecision: resumed.session.latestResult?.controlModel?.refinementDecision ?? null,
        escalationDecision: resumed.session.latestResult?.controlModel?.escalationDecision ?? null,
        refinementInputSummary: resumed.session.latestResult?.controlModel?.targetedRefinement?.refinementInputSummary ?? null,
        selectedEvidence: resumed.session.latestResult?.controlModel?.targetedRefinement?.selectedEvidence ?? [],
        implicatedFiles: resumed.session.latestResult?.controlModel?.targetedRefinement?.implicatedFiles ?? [],
        localizedTargets: resumed.session.latestResult?.controlModel?.targetedRefinement?.localizedTargets ?? [],
        selectedSnippets: resumed.session.latestResult?.controlModel?.targetedRefinement?.selectedSnippets ?? [],
        selectedRanges: resumed.session.latestResult?.controlModel?.targetedRefinement?.selectedRanges ?? [],
        evidenceToSnippetLinks: resumed.session.latestResult?.controlModel?.targetedRefinement?.evidenceToSnippetLinks ?? [],
        selectedVerificationSignals: resumed.session.latestResult?.controlModel?.targetedRefinement?.selectedVerificationSignals ?? [],
        localizationSummary: resumed.session.latestResult?.controlModel?.targetedRefinement?.localizationSummary ?? null,
        refinementContextSummary: resumed.session.latestResult?.controlModel?.targetedRefinement?.refinementContextSummary ?? null,
        refinementAttempted: resumed.session.latestResult?.controlModel?.refinementDecision?.attempted ?? false,
        moreActionBlocked: resumed.session.latestResult?.controlModel?.escalationDecision?.blocked ?? false,
        pendingApprovals: listPendingApprovals(resumed.session.id),
        latestResult,
        recentHistory: resumed.session.latestResult?.recentHistory ?? {
          timeline: [],
          attempts: []
        }
      });
    } catch (error) {
      return reply.status(404).send({
        error: error instanceof Error ? error.message : "Session not found"
      });
    }
  });

  app.post("/sessions/:sessionId/repreview", async (request, reply) => {
    const params = z.object({ sessionId: z.string().min(1) }).parse(request.params);
    z.object({}).passthrough().parse(request.body ?? {});
    const session = getSession(params.sessionId);
    if (!session || !session.latestResult) {
      return reply.status(404).send({ error: "Session not found" });
    }

    const remediation = session.latestResult.remediation;
    if (!remediation || !remediation.rePreviewAvailable) {
      return reply.status(409).send({
        error: remediation?.rePreviewReason ?? "Focused re-preview is not available for this session."
      });
    }

    if (session.latestResult.rePreviewResult) {
      return reply.status(409).send({
        error: "Focused re-preview has already been generated for this apply result."
      });
    }

    const targetFilePaths = remediation.remediationFiles
      .filter((item) => item.rePreviewAllowed)
      .map((item) => item.filePath)
      .slice(0, 3);
    if (targetFilePaths.length === 0) {
      return reply.status(409).send({ error: "No unresolved files are eligible for focused re-preview." });
    }

    const entryFile = targetFilePaths[0]!;
    const entryContents = await fs.readFile(entryFile, "utf8");
    const additionalFileContext = (await Promise.all(targetFilePaths.slice(1).map(async (filePath) => {
      const contents = await fs.readFile(filePath, "utf8");
      return `File: ${filePath}\n${contents}`;
    }))).join("\n\n");
    const client = createModelClient();
    const focusedTask = [
      session.task,
      "",
      "Focused re-preview for unresolved files only.",
      `Only propose patch entries for: ${targetFilePaths.join(", ")}`,
      `Already applied successfully: ${session.latestResult.patchApplyResult?.filesApplied.join(", ") || "none"}`,
      `Still unresolved: ${remediation.unresolvedFiles.join(", ")}`,
      ...remediation.remediationFiles.map((item) => `- ${item.filePath}: ${item.suggestedNextStep}`)
    ].join("\n");
    const targetedContext = [
      remediation.summary,
      remediation.rePreviewReason ?? "",
      ...remediation.remediationFiles.map((item) =>
        `${item.filePath}: ${item.refusalReason}. ${item.explanation}${item.evidenceSummary ? ` Evidence: ${item.evidenceSummary}.` : ""}`
      )
    ].join("\n");

    const generated = await generatePatchPreview({
      task: focusedTask,
      entryFile,
      fileContents: entryContents,
      plan: session.latestResult.plan,
      repoIntelligenceContext: session.latestResult.contextTrace?.repoIntelligenceContext || undefined,
      languageHintContext: session.latestResult.contextTrace?.languageHintContext || undefined,
      grepContext: session.latestResult.contextTrace?.grepContext || undefined,
      additionalFileContext: additionalFileContext || undefined,
      contextSources: targetFilePaths,
      targetedRefinementContext: targetedContext,
      client
    });
    const restrictedPreview = restrictPatchPreviewToFiles(generated, targetFilePaths);
    if (!restrictedPreview) {
      return reply.status(409).send({
        error: "Focused re-preview did not produce patch entries for the unresolved file subset."
      });
    }

    const traceId = `trace-${Date.now()}-${Math.random().toString(36).slice(2, 10)}-repreview`;
    const updatedSession = recordRePreviewResult(params.sessionId, {
      rePreviewResult: {
        targetFilePaths,
        patchPreview: restrictedPreview,
        summary: `Focused re-preview generated for ${targetFilePaths.length === 1 ? targetFilePaths[0] : `${targetFilePaths.length} unresolved files`}.`,
        traceId,
        source: "patch-repreview-v1"
      }
    });
    const latestResult = flattenLatestResult(updatedSession.latestResult);

    return reply.send({
      sessionId: updatedSession.id,
      status: updatedSession.status,
      message: latestResult?.rePreviewResult?.summary ?? "Focused re-preview generated.",
      patchApplyResult: updatedSession.latestResult?.patchApplyResult ?? null,
      remediation: updatedSession.latestResult?.remediation ?? null,
      remediationSummary: updatedSession.latestResult?.remediation?.summary ?? null,
      remediationFiles: updatedSession.latestResult?.remediation?.remediationFiles ?? [],
      rePreviewAvailable: updatedSession.latestResult?.remediation?.rePreviewAvailable ?? false,
      rePreviewResult: updatedSession.latestResult?.rePreviewResult ?? null,
      latestResult,
      recentHistory: updatedSession.latestResult?.recentHistory ?? {
        timeline: [],
        attempts: []
      }
    });
  });

  app.post("/sessions/:sessionId/remediation/reapproval", async (request, reply) => {
    const params = z.object({ sessionId: z.string().min(1) }).parse(request.params);
    const body = remediationFileSchema.parse(request.body ?? {});
    try {
      const { session, approval } = requestRemediationApproval(params.sessionId, { filePath: body.filePath });
      const latestResult = flattenLatestResult(session.latestResult);
      return reply.send({
        sessionId: session.id,
        status: session.status,
        message: `Requested file-scoped approval for ${body.filePath}.`,
        approval,
        remediation: session.latestResult?.remediation ?? null,
        remediationSummary: session.latestResult?.remediation?.summary ?? null,
        remediationFiles: session.latestResult?.remediation?.remediationFiles ?? [],
        rePreviewResult: session.latestResult?.rePreviewResult ?? null,
        latestResult,
        pendingApprovals: listPendingApprovals(session.id),
        recentHistory: session.latestResult?.recentHistory ?? {
          timeline: [],
          attempts: []
        }
      });
    } catch (error) {
      return reply.status(409).send({
        error: error instanceof Error ? error.message : "Failed to request remediation approval."
      });
    }
  });

  app.post("/sessions/:sessionId/remediation/apply", async (request, reply) => {
    const params = z.object({ sessionId: z.string().min(1) }).parse(request.params);
    const body = remediationFileSchema.parse(request.body ?? {});
    try {
      const applied = await applyRemediationFile(params.sessionId, { filePath: body.filePath });
      const latestResult = flattenLatestResult(applied.session.latestResult);
      const remediationVerification = applied.session.latestResult?.remediation?.remediationFiles.find((item) => item.filePath === body.filePath)?.followUp.verification ?? null;
      return reply.send({
        sessionId: applied.session.id,
        status: applied.session.status,
        message: applied.applyOutcome.summary,
        applyOutcome: applied.applyOutcome,
        remediationVerification,
        selectedVerificationHints: remediationVerification?.selectedVerificationHints ?? null,
        verificationHintSummary: remediationVerification?.verificationHintSummary ?? null,
        verificationSelectionReason: remediationVerification?.selectionReason ?? null,
        remediation: applied.session.latestResult?.remediation ?? null,
        remediationSummary: applied.session.latestResult?.remediation?.summary ?? null,
        remediationFiles: applied.session.latestResult?.remediation?.remediationFiles ?? [],
        rePreviewResult: applied.session.latestResult?.rePreviewResult ?? null,
        latestResult,
        pendingApprovals: listPendingApprovals(applied.session.id),
        recentHistory: applied.session.latestResult?.recentHistory ?? {
          timeline: [],
          attempts: []
        }
      });
    } catch (error) {
      return reply.status(409).send({
        error: error instanceof Error ? error.message : "Failed to apply focused remediation patch."
      });
    }
  });

  app.get("/sessions/recovery/status", async (_request, reply) => {
    return reply.send(getSessionStoreDiagnostics());
  });
}
