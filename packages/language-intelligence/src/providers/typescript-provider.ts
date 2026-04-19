import type { LanguageProvider } from "../registry.js";

export const TypeScriptProvider: LanguageProvider = {
  id: "typescript",
  languageIds: ["typescript", "typescriptreact", "javascript", "javascriptreact"],
  capabilities: ["diagnostics", "symbols", "references", "definitions", "rename"]
};
