export interface TsJsSymbolInfo {
  symbols: string[];
  imports: string[];
  exports: string[];
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}

export function extractTsJsSymbolInfo(content: string): TsJsSymbolInfo {
  const symbolMatches = Array.from(
    content.matchAll(
      /\b(?:function|class|interface|type|enum|const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)/g
    )
  )
    .map((match) => match[1])
    .filter((value): value is string => typeof value === "string");

  const importMatches = Array.from(content.matchAll(/\bimport\b[\s\S]*?\bfrom\s+["']([^"']+)["']/g))
    .map((match) => match[1])
    .filter((value): value is string => typeof value === "string");

  const exportMatches = Array.from(
    content.matchAll(/\bexport\s+(?:default\s+)?(?:function|class|interface|type|enum|const|let|var)?\s*([A-Za-z_][A-Za-z0-9_]*)?/g)
  )
    .map((match) => match[1])
    .filter((value): value is string => typeof value === "string" && value.length > 0);

  return {
    symbols: unique(symbolMatches),
    imports: unique(importMatches),
    exports: unique(exportMatches)
  };
}
