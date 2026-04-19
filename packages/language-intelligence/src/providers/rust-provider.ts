import type { LanguageProvider } from "../registry.js";

export const RustProvider: LanguageProvider = {
  id: "rust",
  languageIds: ["rust"],
  capabilities: ["diagnostics", "symbols", "references", "definitions", "rename"]
};
