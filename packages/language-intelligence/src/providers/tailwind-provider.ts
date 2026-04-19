import type { LanguageProvider } from "../registry.js";

export const TailwindProvider: LanguageProvider = {
  id: "tailwind",
  languageIds: ["css", "html", "typescriptreact", "javascriptreact"],
  capabilities: ["diagnostics", "class-intelligence", "config-awareness"]
};
