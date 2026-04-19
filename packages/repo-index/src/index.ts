import { promises as fs } from "node:fs";
import path from "node:path";
import { extractTsJsSymbolInfo } from "./parser/symbol-extractor.js";
import { findFilesByPathOrName, findLikelyRelatedFiles } from "./queries/relevant-files.js";
import { findFilesMentioningSymbol, getFileSymbolInfo } from "./queries/relevant-symbols.js";
import { getFileMetadata } from "./queries/summaries.js";

export type RepoFileLanguage =
  | "typescript"
  | "javascript"
  | "json"
  | "markdown"
  | "text"
  | "unknown";

export interface RepoFileMetadata {
  path: string;
  relativePath: string;
  extension: string;
  language: RepoFileLanguage;
  sizeBytes: number;
  lineCount: number;
  summary: string;
  symbols: string[];
  imports: string[];
  exports: string[];
}

export interface RepoInventory {
  repoPath: string;
  scannedAt: string;
  files: RepoFileMetadata[];
}

export interface RepoSymbolInfo {
  filePath: string;
  symbols: string[];
  imports: string[];
  exports: string[];
}

export interface BuildRepoInventoryInput {
  repoPath: string;
  maxFiles?: number;
}

const DEFAULT_MAX_FILES = 1200;
const MAX_FILE_BYTES = 256 * 1024;
const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".md",
  ".txt",
  ".yml",
  ".yaml"
]);
const SKIP_DIRS = new Set([".git", "node_modules", ".turbo", "dist", "build", "coverage"]);

function clampMaxFiles(maxFiles?: number): number {
  if (typeof maxFiles !== "number" || !Number.isFinite(maxFiles)) {
    return DEFAULT_MAX_FILES;
  }

  const intValue = Math.floor(maxFiles);
  if (intValue < 10) {
    return 10;
  }

  return Math.min(5000, intValue);
}

function detectLanguage(extension: string): RepoFileLanguage {
  if ([".ts", ".tsx"].includes(extension)) {
    return "typescript";
  }
  if ([".js", ".jsx", ".mjs", ".cjs"].includes(extension)) {
    return "javascript";
  }
  if (extension === ".json") {
    return "json";
  }
  if (extension === ".md") {
    return "markdown";
  }
  if ([".txt", ".yml", ".yaml"].includes(extension)) {
    return "text";
  }
  return "unknown";
}

function buildSummary(content: string): string {
  const lines = content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 2);
  const summary = lines.join(" ").slice(0, 220);
  return summary || "No summary available.";
}

async function walkFiles(rootPath: string, maxFiles: number): Promise<string[]> {
  const discovered: string[] = [];
  const queue: string[] = [rootPath];

  while (queue.length > 0 && discovered.length < maxFiles) {
    const current = queue.shift();
    if (!current) {
      continue;
    }

    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (discovered.length >= maxFiles) {
        break;
      }

      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) {
          continue;
        }
        queue.push(fullPath);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      const extension = path.extname(entry.name).toLowerCase();
      if (!TEXT_EXTENSIONS.has(extension)) {
        continue;
      }

      discovered.push(fullPath);
    }
  }

  return discovered;
}

async function toMetadata(repoPath: string, filePath: string): Promise<RepoFileMetadata | null> {
  const stats = await fs.stat(filePath);
  if (stats.size > MAX_FILE_BYTES) {
    return null;
  }

  const content = await fs.readFile(filePath, "utf8");
  const extension = path.extname(filePath).toLowerCase();
  const language = detectLanguage(extension);
  const relativePath = path.relative(repoPath, filePath);
  const lineCount = content ? content.split("\n").length : 0;
  const summary = buildSummary(content);
  const tsJsInfo = language === "typescript" || language === "javascript"
    ? extractTsJsSymbolInfo(content)
    : { symbols: [], imports: [], exports: [] };

  return {
    path: filePath,
    relativePath,
    extension,
    language,
    sizeBytes: stats.size,
    lineCount,
    summary,
    symbols: tsJsInfo.symbols,
    imports: tsJsInfo.imports,
    exports: tsJsInfo.exports
  };
}

export async function buildRepoInventory(input: BuildRepoInventoryInput): Promise<RepoInventory> {
  const maxFiles = clampMaxFiles(input.maxFiles);
  const filePaths = await walkFiles(input.repoPath, maxFiles);
  const files: RepoFileMetadata[] = [];

  for (const filePath of filePaths) {
    try {
      const metadata = await toMetadata(input.repoPath, filePath);
      if (metadata) {
        files.push(metadata);
      }
    } catch {
      continue;
    }
  }

  return {
    repoPath: input.repoPath,
    scannedAt: new Date().toISOString(),
    files
  };
}

export class RepoIntelligenceService {
  constructor(private readonly inventory: RepoInventory) {}

  getInventory(): RepoInventory {
    return this.inventory;
  }

  findFilesByPathOrName(query: string, limit?: number): RepoFileMetadata[] {
    const results = findFilesByPathOrName(this.inventory, query, limit);
    console.info("[repo-intel] query findFilesByPathOrName", { query, resultCount: results.length });
    return results;
  }

  findFilesMentioningSymbol(symbol: string, limit?: number): RepoFileMetadata[] {
    const results = findFilesMentioningSymbol(this.inventory, symbol, limit);
    console.info("[repo-intel] query findFilesMentioningSymbol", { symbol, resultCount: results.length });
    return results;
  }

  findLikelyRelatedFiles(entryFile: string, limit?: number): RepoFileMetadata[] {
    const results = findLikelyRelatedFiles(this.inventory, entryFile, limit);
    console.info("[repo-intel] query findLikelyRelatedFiles", { entryFile, resultCount: results.length });
    return results;
  }

  getFileMetadata(filePath: string): RepoFileMetadata | null {
    return getFileMetadata(this.inventory, filePath);
  }

  getFileSymbolInfo(filePath: string): RepoSymbolInfo | null {
    return getFileSymbolInfo(this.inventory, filePath);
  }
}

export {
  extractTsJsSymbolInfo,
  findFilesByPathOrName,
  findFilesMentioningSymbol,
  findLikelyRelatedFiles,
  getFileMetadata,
  getFileSymbolInfo
};
