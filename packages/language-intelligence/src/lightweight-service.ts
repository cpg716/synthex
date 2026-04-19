import type { RepoFileMetadata, RepoInventory } from "@local-cursor/repo-index";
import { DiagnosticsService } from "./diagnostics-service.js";

export interface FileRelevanceHint {
  filePath: string;
  score: number;
  reasons: string[];
}

export class LightweightLanguageIntelligenceService {
  private readonly diagnostics = new Map<string, string[]>();
  private readonly diagnosticsService = new DiagnosticsService();

  ingestDiagnostics(filePath: string, messages: string[] = []): void {
    this.diagnostics.set(filePath, messages);
  }

  getDiagnosticsSummary(filePath: string) {
    return this.diagnosticsService.summarize(filePath, this.diagnostics.get(filePath) ?? []);
  }

  lookupSymbol(inventory: RepoInventory, symbol: string): RepoFileMetadata[] {
    const normalized = symbol.trim().toLowerCase();
    if (!normalized) {
      return [];
    }

    return inventory.files.filter((file) =>
      file.symbols.some((value) => value.toLowerCase() === normalized) ||
      file.exports.some((value) => value.toLowerCase() === normalized) ||
      file.imports.some((value) => value.toLowerCase().includes(normalized))
    );
  }

  getImportExportHints(file: RepoFileMetadata): string[] {
    const hints: string[] = [];
    if (file.imports.length > 0) {
      hints.push(`imports=${file.imports.length}`);
    }
    if (file.exports.length > 0) {
      hints.push(`exports=${file.exports.length}`);
    }
    if (file.language === "typescript" || file.language === "javascript") {
      hints.push(`symbols=${file.symbols.length}`);
    }
    return hints;
  }

  rankFileRelevance(
    inventory: RepoInventory,
    entryFile: string,
    candidates: RepoFileMetadata[]
  ): FileRelevanceHint[] {
    const entry = inventory.files.find((file) => file.path === entryFile || file.relativePath === entryFile);
    if (!entry) {
      return [];
    }

    return candidates
      .map((candidate) => {
        const reasons: string[] = [];
        let score = 0;

        if (candidate.language === entry.language) {
          score += 2;
          reasons.push("same-language");
        }

        const entryDir = entry.relativePath.split("/").slice(0, -1).join("/");
        const candidateDir = candidate.relativePath.split("/").slice(0, -1).join("/");
        if (entryDir === candidateDir) {
          score += 3;
          reasons.push("same-directory");
        }

        const sharedImports = candidate.imports.filter((item) => entry.imports.includes(item)).length;
        if (sharedImports > 0) {
          score += sharedImports;
          reasons.push(`shared-imports=${sharedImports}`);
        }

        const sharedExports = candidate.exports.filter((item) => entry.exports.includes(item)).length;
        if (sharedExports > 0) {
          score += sharedExports;
          reasons.push(`shared-exports=${sharedExports}`);
        }

        return {
          filePath: candidate.path,
          score,
          reasons
        };
      })
      .filter((hint) => hint.score > 0)
      .sort((a, b) => b.score - a.score || a.filePath.localeCompare(b.filePath));
  }
}
