import type {
  ControlModelAutonomyHints,
  ControlModelPatchEscalationDecision,
  ControlModelDecisionTrace,
  ControlModelRefinementDecision,
  TargetedRefinementInputBundle,
  ContextPruneResult,
  ContextTrace,
  ExecutionTrace,
  TaskPlan,
  ToolGovernorDecisionTrace
} from "@synthex/shared";
import { pruneContext } from "@synthex/control-model";
import { readFileTool, grepSearchTool } from "@synthex/tools";
import { LightweightLanguageIntelligenceService } from "@synthex/language-intelligence";
import { buildRepoInventory, RepoIntelligenceService } from "@synthex/repo-index";
import { ToolGovernor } from "@synthex/tool-governor";

const MAX_STEPS = 2;
const MAX_GREP_RESULTS = 5;
const MAX_EXTRA_FILE_CHARS = 1500;
const MAX_REPO_FILES = 800;
const MAX_REPO_CANDIDATES = 6;

export interface ExecutePlanInput {
  traceId: string;
  sessionId: string;
  task: string;
  repoPath: string;
  entryFile: string;
  entryFileContents: string;
  plan: TaskPlan;
  governor: ToolGovernor;
  limits?: {
    maxSteps?: 1 | 2;
    allowGrep?: boolean;
    allowExtraFileRead?: boolean;
  };
  controlModel?: {
    workflow: "bugfix" | "refactor" | "feature" | "investigation" | "test_fix" | "review";
    autonomyHints: ControlModelAutonomyHints;
    refinementDecision?: ControlModelRefinementDecision | null;
    escalationDecision?: ControlModelPatchEscalationDecision | null;
    targetedRefinement?: TargetedRefinementInputBundle | null;
    initialDecisions?: ControlModelDecisionTrace[];
  };
}

export interface ExecutePlanOutput {
  steps: string[];
  executionTrace: ExecutionTrace;
  contextTrace: ContextTrace;
  repoIntelligenceContext: string;
  languageHintContext: string;
  grepContext: string;
  additionalFileContext: string;
  contextSources: string[];
}

function getEntryStem(entryFile: string): string {
  const base = entryFile.split("/").pop() ?? "";
  return base.split(".")[0] ?? "";
}

function isRepoAwareTask(task: string): boolean {
  return /repo|across|usage|usages|reference|references|where|search|symbol|grep/i.test(task);
}

function deriveSingleQuery(input: ExecutePlanInput): string | null {
  const taskSymbols = Array.from(input.task.matchAll(/`([A-Za-z_][A-Za-z0-9_]*)`/g))
    .map((match) => match[1])
    .filter((token): token is string => typeof token === "string");
  if (taskSymbols.length > 0) {
    return taskSymbols[0] ?? null;
  }

  const summarySymbols = Array.from(input.plan.summary.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g))
    .map((match) => match[1])
    .filter((token): token is string => typeof token === "string" && token.length >= 5);
  if (summarySymbols.length > 0) {
    return summarySymbols[0] ?? null;
  }

  const entryStem = getEntryStem(input.entryFile);
  if (/^[A-Za-z_][A-Za-z0-9_]{1,60}$/.test(entryStem)) {
    return entryStem;
  }

  return null;
}

function isRepoQueryTask(task: string): boolean {
  return /repo|across|usage|usages|reference|references|where|search|symbol|related/i.test(task);
}

function formatRepoCandidates(candidates: ReturnType<RepoIntelligenceService["findLikelyRelatedFiles"]>): string {
  if (candidates.length === 0) {
    return "No repo-intelligence candidates.";
  }

  return candidates
    .map((file) => `${file.path} [${file.language}] symbols=${file.symbols.length} imports=${file.imports.length}`)
    .join("\n");
}

export async function executePlan(input: ExecutePlanInput): Promise<ExecutePlanOutput> {
  const maxSteps = input.limits?.maxSteps ?? MAX_STEPS;
  const allowGrep = input.limits?.allowGrep ?? true;
  const allowExtraFileRead = input.limits?.allowExtraFileRead ?? true;
  const steps: string[] = [];
  const toolDecisions: ToolGovernorDecisionTrace[] = [];
  const contextSources = [input.entryFile];
  const query = deriveSingleQuery(input);
  let repoIntelligenceContext = "No repo-intelligence context.";
  let languageHintContext = "No language-intelligence hints.";
  let grepContext = "No grep_search results.";
  let additionalFileContext = "No additional file context.";
  let grepUsed = false;
  let grepQuery: string | null = null;
  let extraFileRead: string | null = null;
  let contextPruning: ContextPruneResult | null = null;
  const refinementDecision = input.controlModel?.refinementDecision ?? null;
  const escalationDecision = input.controlModel?.escalationDecision ?? null;
  const targetedRefinement = input.controlModel?.targetedRefinement ?? null;
  const controlModelDecisions: ControlModelDecisionTrace[] = [
    ...(input.controlModel?.initialDecisions ?? [])
  ];

  const addDecision = (action: string): ToolGovernorDecisionTrace => {
    const decision = input.governor.evaluateAction({
      traceId: input.traceId,
      sessionId: input.sessionId,
      action
    });
    const trace: ToolGovernorDecisionTrace = {
      traceId: decision.traceId,
      action: decision.action,
      risk: decision.risk,
      result: decision.result,
      reason: decision.reason
    };
    toolDecisions.push(trace);
    return trace;
  };

  console.info("[executor] loop start", {
    maxSteps,
    allowGrep,
    allowExtraFileRead,
    entryFile: input.entryFile
  });

  const repoDecision = addDecision("repo_intelligence_query");
  let mergedCandidates: ReturnType<RepoIntelligenceService["findLikelyRelatedFiles"]> = [];
  let relevanceHints: ReturnType<LightweightLanguageIntelligenceService["rankFileRelevance"]> = [];

  if (repoDecision.result === "auto-approved") {
    const inventory = await buildRepoInventory({
      repoPath: input.repoPath,
      maxFiles: MAX_REPO_FILES
    });
    const repoService = new RepoIntelligenceService(inventory);
    const languageService = new LightweightLanguageIntelligenceService();
    const langDecision = addDecision("language_intelligence_query");
    languageService.ingestDiagnostics(input.entryFile, []);

    const related = repoService.findLikelyRelatedFiles(input.entryFile, MAX_REPO_CANDIDATES);
    const symbolCandidates = query
      ? repoService.findFilesMentioningSymbol(query, MAX_REPO_CANDIDATES)
      : [];
    mergedCandidates = Array.from(
      new Map(
        [...related, ...symbolCandidates]
          .filter((file) => file.path !== input.entryFile)
          .map((file) => [file.path, file])
      ).values()
    ).slice(0, MAX_REPO_CANDIDATES);

    if (langDecision.result === "auto-approved") {
      relevanceHints = languageService.rankFileRelevance(inventory, input.entryFile, mergedCandidates);
    }
    repoIntelligenceContext = formatRepoCandidates(mergedCandidates);
    languageHintContext = relevanceHints.length === 0
      ? "No language-intelligence relevance hints."
      : relevanceHints.map((hint) => `${hint.filePath} score=${hint.score} reasons=${hint.reasons.join(",")}`).join("\n");

    console.info("[executor] repo-intelligence pass", {
      inventoryFileCount: inventory.files.length,
      candidateCount: mergedCandidates.length
    });
    console.info("[executor] language-intelligence hints used", {
      hintCount: relevanceHints.length
    });
  }

  if (allowGrep && steps.length < maxSteps && isRepoAwareTask(input.task) && isRepoQueryTask(input.task)) {
    const shouldPreferGrep = input.controlModel?.autonomyHints.preferGrep ?? true;
    const grepDecision = addDecision("grep_search");
    if (query) {
      grepQuery = query;
      if (grepDecision.result === "auto-approved" && shouldPreferGrep) {
        const grepResult = await grepSearchTool({
          query,
          path: input.repoPath,
          maxResults: MAX_GREP_RESULTS
        });
        steps.push("grep_search");
        grepUsed = true;
        grepContext = grepResult.matches.length === 0
          ? `Query: ${query}\n  No matches.`
          : [
              `Query: ${query}`,
              ...grepResult.matches.map((match) => `  ${match.filePath}:${match.lineNumber}: ${match.lineText}`)
            ].join("\n");

        console.info("[executor] step grep_search", {
          query,
          matchCount: grepResult.matches.length
        });
      }
    }
  }

  const summaryCandidates: Array<{ text: string; source: "repo" | "language" | "grep" | "file" | "refinement"; priority?: number }> = [
    ...(targetedRefinement?.selectedEvidence ?? []).map((item, index) => ({
      text: item.summary,
      source: "refinement" as const,
      priority: Math.max(6, 10 - index)
    })),
    ...(targetedRefinement?.localizedTargets ?? []).map((item, index) => ({
      text: `${item.filePath}:${item.startLine ?? "?"}-${item.endLine ?? item.startLine ?? "?"} ${item.summary}`,
      source: "refinement" as const,
      priority: Math.max(7, 11 - index)
    })),
    ...(targetedRefinement?.selectedSnippets ?? []).map((item, index) => ({
      text: `${item.filePath}:${item.startLine ?? "?"} ${item.snippet}`,
      source: "refinement" as const,
      priority: Math.max(6, 10 - index)
    })),
    ...repoIntelligenceContext.split("\n")
      .filter((line) => line.trim() && !line.includes("No repo-intelligence"))
      .map((line, index) => ({ text: line, source: "repo" as const, priority: Math.max(1, 6 - index) })),
    ...languageHintContext.split("\n")
      .filter((line) => line.trim() && !line.includes("No language-intelligence"))
      .map((line, index) => ({ text: line, source: "language" as const, priority: Math.max(1, 4 - index) })),
    ...grepContext.split("\n")
      .filter((line) => line.trim() && !line.includes("No grep_search"))
      .map((line, index) => ({ text: line, source: "grep" as const, priority: Math.max(1, 5 - index) })),
    {
      text: `Entry file: ${input.entryFile}`,
      source: "file" as const,
      priority: 10
    }
  ];

  const fileCandidates = [
    { path: input.entryFile, source: "entry" as const, score: 10 },
    ...(targetedRefinement?.localizedTargets ?? []).map((target, index) => ({
      path: target.filePath,
      source: "refinement" as const,
      score: Math.max(7, 11 - index)
    })),
    ...(targetedRefinement?.implicatedFiles ?? []).map((filePath, index) => ({
      path: filePath,
      source: "refinement" as const,
      score: Math.max(5, 9 - index)
    })),
    ...mergedCandidates.map((file, index) => ({ path: file.path, source: "repo" as const, score: Math.max(1, 5 - index) })),
    ...relevanceHints.map((hint, index) => ({ path: hint.filePath, source: "language" as const, score: hint.score + Math.max(0, 3 - index) })),
    ...(grepContext.includes("No matches.")
      ? []
      : grepContext
          .split("\n")
          .map((line) => line.trim())
          .filter((line) => line.startsWith("/") && line.includes(":"))
          .map((line, index) => ({ path: line.split(":")[0]!, source: "grep" as const, score: Math.max(1, 4 - index) })))
  ];

  contextPruning = pruneContext({
    workflow: input.controlModel?.workflow ?? "investigation",
    fileCandidates,
    summaryCandidates,
    preferRepoIntelligence: input.controlModel?.autonomyHints.preferRepoIntelligence,
    preferGrep: input.controlModel?.autonomyHints.preferGrep,
    refinementMode: refinementDecision?.contextMode ?? "preserve"
  });
  if (refinementDecision) {
    controlModelDecisions.push({
      stage: "refinement_decision",
      selectedWorkflow: input.controlModel?.workflow,
      summary: refinementDecision.summary,
      rationale: [refinementDecision.rationale],
      nextStep: refinementDecision.nextStep
    });
  }
  if (targetedRefinement) {
    controlModelDecisions.push({
      stage: "targeted_refinement",
      selectedWorkflow: input.controlModel?.workflow,
      summary: targetedRefinement.refinementInputSummary,
      rationale: [
        targetedRefinement.refinementContextSummary,
        ...targetedRefinement.selectedVerificationSignals.slice(0, 2)
      ]
    });
    if (targetedRefinement.localizedTargets.length > 0) {
      controlModelDecisions.push({
        stage: "precision_localization",
        selectedWorkflow: input.controlModel?.workflow,
        summary: targetedRefinement.localizationSummary,
        rationale: targetedRefinement.localizedTargets.slice(0, 2).map((target) => target.summary)
      });
    }
  }
  if (escalationDecision) {
    controlModelDecisions.push({
      stage: "patch_escalation",
      selectedWorkflow: input.controlModel?.workflow,
      summary: escalationDecision.summary,
      rationale: [escalationDecision.reason]
    });
  }
  controlModelDecisions.push({
    stage: "context_pruning",
    selectedWorkflow: input.controlModel?.workflow,
    summary: contextPruning.summary,
    rationale: [contextPruning.rationale]
  });
  repoIntelligenceContext = contextPruning.selectedSummaries.filter((line) => repoIntelligenceContext.includes(line)).join("\n")
    || repoIntelligenceContext;
  languageHintContext = contextPruning.selectedSummaries.filter((line) => languageHintContext.includes(line)).join("\n")
    || languageHintContext;
  grepContext = contextPruning.selectedSummaries.filter((line) => grepContext.includes(line)).join("\n")
    || grepContext;

  if (allowExtraFileRead && steps.length < maxSteps) {
    const readDecision = addDecision("read_file");
    const hintedExtraPath = contextPruning.selectedFiles.find((filePath) => filePath !== input.entryFile);
    const extraPath = hintedExtraPath;
    if (readDecision.result === "auto-approved" && extraPath && extraPath !== input.entryFile) {
      try {
        const extraContents = await readFileTool(extraPath);
        additionalFileContext = `File: ${extraPath}\n${extraContents.slice(0, MAX_EXTRA_FILE_CHARS)}`;
        if (!contextSources.includes(extraPath)) {
          contextSources.push(extraPath);
        }
        steps.push("read_file");
        extraFileRead = extraPath;
        console.info("[executor] step read_file", { filePath: extraPath });
      } catch (error) {
        console.warn("[executor] read_file skipped", {
          filePath: extraPath,
          error: error instanceof Error ? error.message : "Unknown read error."
        });
      }
    }
  }

  if (steps.length === 0) {
    steps.push("entry_file_only");
    console.info("[executor] step entry_file_only", { entryFile: input.entryFile });
  }

  console.info("[executor] final context sources", { contextSources, steps });

  const executionTrace: ExecutionTrace = {
    traceId: input.traceId,
    stepsAttempted: steps,
    repoIntelligenceQuery: query,
    grepUsed,
    grepQuery,
    extraFileRead,
    selectedContextSources: contextSources,
    toolDecisions,
    controlModelDecisions,
    targetedRefinement
  };

  const contextTrace: ContextTrace = {
    contextSources,
    repoIntelligenceContext,
    languageHintContext,
    grepContext,
    additionalFileContext,
    contextPruning,
    refinementDecision,
    escalationDecision,
    targetedRefinement
  };

  return {
    steps,
    executionTrace,
    contextTrace,
    repoIntelligenceContext,
    languageHintContext,
    grepContext,
    additionalFileContext,
    contextSources
  };
}
