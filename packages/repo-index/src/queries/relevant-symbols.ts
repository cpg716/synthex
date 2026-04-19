import type { RepoFileMetadata, RepoInventory, RepoSymbolInfo } from "../index.js";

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

export function findFilesMentioningSymbol(
  inventory: RepoInventory,
  symbol: string,
  limit?: number
): RepoFileMetadata[] {
  const normalized = symbol.trim();
  if (!normalized) {
    return [];
  }

  const cappedLimit = clampLimit(limit);
  const lower = normalized.toLowerCase();

  return inventory.files
    .filter((file) => {
      const inSymbols = file.symbols.some((item) => item.toLowerCase() === lower);
      const inExports = file.exports.some((item) => item.toLowerCase() === lower);
      const inImports = file.imports.some((item) => item.toLowerCase().includes(lower));
      const inSummary = file.summary.toLowerCase().includes(lower);
      return inSymbols || inExports || inImports || inSummary;
    })
    .slice(0, cappedLimit);
}

export function getFileSymbolInfo(inventory: RepoInventory, filePath: string): RepoSymbolInfo | null {
  const match = inventory.files.find((file) => file.path === filePath || file.relativePath === filePath);
  if (!match) {
    return null;
  }

  return {
    filePath: match.path,
    symbols: match.symbols,
    imports: match.imports,
    exports: match.exports
  };
}
