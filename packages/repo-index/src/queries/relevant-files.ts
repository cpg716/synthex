import type { RepoFileMetadata, RepoInventory } from "../index.js";

const DEFAULT_LIMIT = 10;

function clampLimit(limit?: number): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) {
    return DEFAULT_LIMIT;
  }

  const intLimit = Math.floor(limit);
  if (intLimit < 1) {
    return 1;
  }

  return Math.min(50, intLimit);
}

function basename(filePath: string): string {
  const parts = filePath.split("/");
  return parts[parts.length - 1] ?? filePath;
}

export function findFilesByPathOrName(
  inventory: RepoInventory,
  query: string,
  limit?: number
): RepoFileMetadata[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return [];
  }

  const cappedLimit = clampLimit(limit);
  return inventory.files
    .filter((file) =>
      file.relativePath.toLowerCase().includes(normalized) || basename(file.relativePath).toLowerCase().includes(normalized)
    )
    .slice(0, cappedLimit);
}

export function findLikelyRelatedFiles(
  inventory: RepoInventory,
  entryFile: string,
  limit?: number
): RepoFileMetadata[] {
  const entry = inventory.files.find((file) => file.path === entryFile || file.relativePath === entryFile);
  if (!entry) {
    return [];
  }

  const cappedLimit = clampLimit(limit);
  const entryDir = entry.relativePath.split("/").slice(0, -1).join("/");

  const scored = inventory.files
    .filter((file) => file.path !== entry.path)
    .map((file) => {
      let score = 0;
      const fileDir = file.relativePath.split("/").slice(0, -1).join("/");
      if (fileDir === entryDir) {
        score += 5;
      }
      if (file.language === entry.language) {
        score += 2;
      }
      const sharedImports = file.imports.filter((importValue) => entry.imports.includes(importValue)).length;
      score += sharedImports;
      return { file, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.file.relativePath.localeCompare(b.file.relativePath))
    .slice(0, cappedLimit)
    .map((item) => item.file);

  return scored;
}
