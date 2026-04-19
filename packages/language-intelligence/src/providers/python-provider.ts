import type { LanguageProvider } from "../registry.js";

export const PythonProvider: LanguageProvider = {
  id: "python",
  languageIds: ["python"],
  capabilities: ["diagnostics", "symbols", "references", "definitions"]
};
