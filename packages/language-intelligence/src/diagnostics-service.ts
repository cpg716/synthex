export interface FileDiagnosticSummary {
  filePath: string;
  errors: number;
  warnings: number;
  messages: string[];
}

export class DiagnosticsService {
  summarize(filePath: string, messages: string[] = []): FileDiagnosticSummary {
    const errors = messages.filter((message) => message.toLowerCase().includes("error")).length;
    const warnings = messages.filter((message) => message.toLowerCase().includes("warn")).length;

    return {
      filePath,
      errors,
      warnings,
      messages
    };
  }
}
