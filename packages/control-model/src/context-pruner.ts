import type { ContextPruneResult, WorkflowKind } from "@synthex/shared";

export interface ContextFileCandidate {
  path: string;
  source: "entry" | "repo" | "language" | "grep";
  score?: number;
}

export interface ContextSummaryCandidate {
  text: string;
  source: "repo" | "language" | "grep" | "file";
  priority?: number;
}

export interface PruneContextInput {
  workflow: WorkflowKind;
  fileCandidates: ContextFileCandidate[];
  summaryCandidates: ContextSummaryCandidate[];
  preferRepoIntelligence?: boolean;
  preferGrep?: boolean;
}

function sourcePriority(source: ContextFileCandidate["source"], input: PruneContextInput): number {
  if (source === "entry") {
    return 100;
  }
  if (source === "repo") {
    return input.preferRepoIntelligence ? 80 : 55;
  }
  if (source === "grep") {
    return input.preferGrep ? 75 : 50;
  }
  return 45;
}

export function pruneContext(input: PruneContextInput): ContextPruneResult {
  const maxFiles = input.workflow === "investigation" || input.workflow === "review" ? 2 : 3;
  const maxSummaries = input.workflow === "investigation" || input.workflow === "review" ? 3 : 5;
  const selectedFiles = [...input.fileCandidates]
    .sort((a, b) => (sourcePriority(b.source, input) + (b.score ?? 0)) - (sourcePriority(a.source, input) + (a.score ?? 0)))
    .map((item) => item.path)
    .filter((value, index, array) => array.indexOf(value) === index)
    .slice(0, maxFiles);
  const selectedSummaries = [...input.summaryCandidates]
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))
    .map((item) => item.text)
    .filter((value, index, array) => array.indexOf(value) === index)
    .slice(0, maxSummaries);
  const droppedItems = [
    ...input.fileCandidates
      .map((item) => item.path)
      .filter((path) => !selectedFiles.includes(path)),
    ...input.summaryCandidates
      .map((item) => item.text)
      .filter((text) => !selectedSummaries.includes(text))
  ];
  const preferredSources = [
    "entry",
    ...(input.preferRepoIntelligence ? ["repo"] : []),
    ...(input.preferGrep ? ["grep"] : []),
    "language"
  ];

  return {
    maxFiles,
    maxSummaries,
    selectedFiles,
    selectedSummaries,
    droppedItems,
    preferredSources,
    rationale: `Kept ${selectedFiles.length} file candidates and ${selectedSummaries.length} compact summaries for the ${input.workflow} workflow.`,
    summary: `Context pruning kept ${selectedFiles.length} files and ${selectedSummaries.length} summaries.`
  };
}
