export interface LanguageDiagnostic {
  filePath: string;
  severity: "error" | "warning" | "info";
  message: string;
  source?: string;
}

export interface LanguageSymbol {
  name: string;
  kind: string;
  filePath: string;
}

export interface LanguageReference {
  symbol: string;
  filePath: string;
  line?: number;
}
