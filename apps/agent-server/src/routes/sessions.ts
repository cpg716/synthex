import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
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
  resumeSession
} from "../services/session-service.js";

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
    const latestResult = session.latestResult
      ? {
          ...session.latestResult,
          patchApplyResult: session.latestResult.patchApplyResult ?? null,
          targetedRefinement: session.latestResult.controlModel?.targetedRefinement ?? null,
          refinementDecision: session.latestResult.controlModel?.refinementDecision ?? null,
          escalationDecision: session.latestResult.controlModel?.escalationDecision ?? null,
          refinementInputSummary: session.latestResult.controlModel?.targetedRefinement?.refinementInputSummary ?? null,
          selectedEvidence: session.latestResult.controlModel?.targetedRefinement?.selectedEvidence ?? [],
          implicatedFiles: session.latestResult.controlModel?.targetedRefinement?.implicatedFiles ?? [],
          localizedTargets: session.latestResult.controlModel?.targetedRefinement?.localizedTargets ?? [],
          selectedSnippets: session.latestResult.controlModel?.targetedRefinement?.selectedSnippets ?? [],
          selectedRanges: session.latestResult.controlModel?.targetedRefinement?.selectedRanges ?? [],
          evidenceToSnippetLinks: session.latestResult.controlModel?.targetedRefinement?.evidenceToSnippetLinks ?? [],
          selectedVerificationSignals: session.latestResult.controlModel?.targetedRefinement?.selectedVerificationSignals ?? [],
          localizationSummary: session.latestResult.controlModel?.targetedRefinement?.localizationSummary ?? null,
          refinementContextSummary: session.latestResult.controlModel?.targetedRefinement?.refinementContextSummary ?? null,
          refinementAttempted: session.latestResult.controlModel?.refinementDecision?.attempted ?? false,
          moreActionBlocked: session.latestResult.controlModel?.escalationDecision?.blocked ?? false
        }
      : null;
    return reply.send({
      sessionId: session.id,
      status: session.status,
      workflowProfile: session.latestResult?.workflowProfile ?? null,
      controlModel: session.latestResult?.controlModel ?? null,
      patchApplyResult: session.latestResult?.patchApplyResult ?? null,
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
      const latestResult = resumed.session.latestResult
        ? {
            ...resumed.session.latestResult,
            patchApplyResult: resumed.session.latestResult.patchApplyResult ?? null,
            targetedRefinement: resumed.session.latestResult.controlModel?.targetedRefinement ?? null,
            refinementDecision: resumed.session.latestResult.controlModel?.refinementDecision ?? null,
            escalationDecision: resumed.session.latestResult.controlModel?.escalationDecision ?? null,
            refinementInputSummary: resumed.session.latestResult.controlModel?.targetedRefinement?.refinementInputSummary ?? null,
            selectedEvidence: resumed.session.latestResult.controlModel?.targetedRefinement?.selectedEvidence ?? [],
            implicatedFiles: resumed.session.latestResult.controlModel?.targetedRefinement?.implicatedFiles ?? [],
            localizedTargets: resumed.session.latestResult.controlModel?.targetedRefinement?.localizedTargets ?? [],
            selectedSnippets: resumed.session.latestResult.controlModel?.targetedRefinement?.selectedSnippets ?? [],
            selectedRanges: resumed.session.latestResult.controlModel?.targetedRefinement?.selectedRanges ?? [],
            evidenceToSnippetLinks: resumed.session.latestResult.controlModel?.targetedRefinement?.evidenceToSnippetLinks ?? [],
            selectedVerificationSignals: resumed.session.latestResult.controlModel?.targetedRefinement?.selectedVerificationSignals ?? [],
            localizationSummary: resumed.session.latestResult.controlModel?.targetedRefinement?.localizationSummary ?? null,
            refinementContextSummary: resumed.session.latestResult.controlModel?.targetedRefinement?.refinementContextSummary ?? null,
            refinementAttempted: resumed.session.latestResult.controlModel?.refinementDecision?.attempted ?? false,
            moreActionBlocked: resumed.session.latestResult.controlModel?.escalationDecision?.blocked ?? false
          }
        : null;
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

  app.get("/sessions/recovery/status", async (_request, reply) => {
    return reply.send(getSessionStoreDiagnostics());
  });
}
