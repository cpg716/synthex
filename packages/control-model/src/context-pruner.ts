import type { ContextPruneResult } from "@local-cursor/shared";

export function pruneContext(files: string[], summaries: string[]): ContextPruneResult {
  return {
    selectedFiles: files.slice(0, 5),
    selectedSummaries: summaries.slice(0, 5),
    droppedItems: [...files.slice(5), ...summaries.slice(5)],
    rationale: "Selected the highest-priority first items for the initial prompt."
  };
}
