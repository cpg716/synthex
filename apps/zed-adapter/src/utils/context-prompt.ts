import type { ZedEditorContext } from "../types.js";

function formatOpenFiles(openFilePaths: string[] | undefined): string {
  if (!openFilePaths?.length) {
    return "none";
  }
  return openFilePaths.slice(0, 10).join(", ");
}

export function buildTaskWithEditorContext(task: string, context: ZedEditorContext): string {
  const trimmedTask = task.trim();
  const selectedText = (context.selectedText ?? "").trim();
  const selectedBlock = selectedText ? selectedText.slice(0, 1200) : "none";

  return [
    trimmedTask,
    "",
    "Editor Context:",
    `- workspace: ${context.repoPath}`,
    `- currentFile: ${context.currentFilePath ?? "none"}`,
    `- openFiles: ${formatOpenFiles(context.openFilePaths)}`,
    `- selection: ${selectedBlock}`
  ].join("\n");
}
