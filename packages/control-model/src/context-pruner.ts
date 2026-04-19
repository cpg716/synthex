import type { ContextPruneResult, WorkflowKind } from "@synthex/shared";

export interface ContextFileCandidate {
  path: string;
  source: "entry" | "repo" | "language" | "grep" | "refinement";
  score?: number;
}

export interface ContextSummaryCandidate {
  text: string;
  source: "repo" | "language" | "grep" | "file" | "refinement";
  priority?: number;
}

export interface PruneContextInput {
  workflow: WorkflowKind;
  fileCandidates: ContextFileCandidate[];
  summaryCandidates: ContextSummaryCandidate[];
  preferRepoIntelligence?: boolean;
  preferGrep?: boolean;
  refinementMode?: "preserve" | "tighter" | "reduced";
}

function sourcePriority(source: ContextFileCandidate["source"], input: PruneContextInput): number {
  if (source === "entry") {
    return 100;
  }
  if (source === "repo") {
    return input.preferRepoIntelligence ? 80 : 55;
  }
  if (source === "refinement") {
    return 85;
  }
  if (source === "grep") {
    return input.preferGrep ? 75 : 50;
  }
  return 45;
}

export function pruneContext(input: PruneContextInput): ContextPruneResult {
  const baseMaxFiles = input.workflow === "investigation" || input.workflow === "review" ? 2 : 3;
  const baseMaxSummaries = input.workflow === "investigation" || input.workflow === "review" ? 3 : 5;
  const maxFiles = input.refinementMode === "reduced"
    ? Math.max(1, baseMaxFiles - 1)
    : input.refinementMode === "tighter"
      ? Math.max(2, baseMaxFiles - 1)
      : baseMaxFiles;
  const maxSummaries = input.refinementMode === "reduced"
    ? Math.max(2, baseMaxSummaries - 2)
    : input.refinementMode === "tighter"
      ? Math.max(3, baseMaxSummaries - 1)
      : baseMaxSummaries;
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
    rationale: `Kept ${selectedFiles.length} file candidates and ${selectedSummaries.length} compact summaries for the ${input.workflow} workflow${input.refinementMode && input.refinementMode !== "preserve" ? ` with ${input.refinementMode} refinement` : ""}.`,
    summary: `Context pruning kept ${selectedFiles.length} files and ${selectedSummaries.length} summaries${input.refinementMode && input.refinementMode !== "preserve" ? ` (${input.refinementMode})` : ""}.`
  };
}
