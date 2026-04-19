export interface SymbolInfo {
  name: string;
  kind: string;
  filePath: string;
  startLine?: number;
  endLine?: number;
}

export class SymbolsService {
  rank(symbols: SymbolInfo[]): SymbolInfo[] {
    return [...symbols].sort((a, b) => a.name.localeCompare(b.name));
  }
}
