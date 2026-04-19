import type { TaskPlan } from "@local-cursor/shared";
import { readFileTool, grepSearchTool } from "@local-cursor/tools";
import { LightweightLanguageIntelligenceService } from "@local-cursor/language-intelligence";
import { buildRepoInventory, RepoIntelligenceService } from "@local-cursor/repo-index";

const MAX_STEPS = 2;
const MAX_GREP_RESULTS = 5;
const MAX_EXTRA_FILE_CHARS = 1500;
const MAX_REPO_FILES = 800;
const MAX_REPO_CANDIDATES = 6;

export interface ExecutePlanInput {
  task: string;
  repoPath: string;
  entryFile: string;
  entryFileContents: string;
  plan: TaskPlan;
}

export interface ExecutePlanOutput {
  steps: string[];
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
  const steps: string[] = [];
  const contextSources = [input.entryFile];
  let repoIntelligenceContext = "No repo-intelligence context.";
  let languageHintContext = "No language-intelligence hints.";
  let grepContext = "No grep_search results.";
  let additionalFileContext = "No additional file context.";

  console.info("[executor] loop start", {
    maxSteps: MAX_STEPS,
    entryFile: input.entryFile
  });

  const inventory = await buildRepoInventory({
    repoPath: input.repoPath,
    maxFiles: MAX_REPO_FILES
  });
  const repoService = new RepoIntelligenceService(inventory);
  const languageService = new LightweightLanguageIntelligenceService();
  languageService.ingestDiagnostics(input.entryFile, []);

  const query = deriveSingleQuery(input);
  const related = repoService.findLikelyRelatedFiles(input.entryFile, MAX_REPO_CANDIDATES);
  const symbolCandidates = query
    ? repoService.findFilesMentioningSymbol(query, MAX_REPO_CANDIDATES)
    : [];
  const mergedCandidates = Array.from(
    new Map(
      [...related, ...symbolCandidates]
        .filter((file) => file.path !== input.entryFile)
        .map((file) => [file.path, file])
    ).values()
  ).slice(0, MAX_REPO_CANDIDATES);

  const relevanceHints = languageService.rankFileRelevance(inventory, input.entryFile, mergedCandidates);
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

  if (steps.length < MAX_STEPS && isRepoAwareTask(input.task) && isRepoQueryTask(input.task)) {
    const query = deriveSingleQuery(input);
    if (query) {
      const grepResult = await grepSearchTool({
        query,
        path: input.repoPath,
        maxResults: MAX_GREP_RESULTS
      });
      steps.push("grep_search");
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

  if (steps.length < MAX_STEPS) {
    const hintedExtraPath = relevanceHints[0]?.filePath;
    const grepExtraPath = grepContext.includes("No matches.")
      ? undefined
      : grepContext
          .split("\n")
          .map((line) => line.trim())
          .filter((line) => line.startsWith("/") && line.includes(":"))[0]
          ?.split(":")[0];
    const extraPath = hintedExtraPath ?? grepExtraPath;
    if (extraPath && extraPath !== input.entryFile) {
      try {
        const extraContents = await readFileTool(extraPath);
        additionalFileContext = `File: ${extraPath}\n${extraContents.slice(0, MAX_EXTRA_FILE_CHARS)}`;
        contextSources.push(extraPath);
        steps.push("read_file");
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
  return {
    steps,
    repoIntelligenceContext,
    languageHintContext,
    grepContext,
    additionalFileContext,
    contextSources
  };
}
