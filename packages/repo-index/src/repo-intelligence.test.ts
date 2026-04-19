import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  RepoIntelligenceService,
  buildRepoInventory,
  extractTsJsSymbolInfo
} from "./index.js";

test("buildRepoInventory creates file inventory with metadata", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "repo-intel-inventory-"));
  await fs.writeFile(path.join(repoPath, "a.ts"), "export const alpha = 1;\n", "utf8");
  await fs.writeFile(path.join(repoPath, "b.js"), "function beta() { return 2; }\n", "utf8");

  const inventory = await buildRepoInventory({ repoPath, maxFiles: 20 });
  assert.equal(inventory.files.length >= 2, true);
  const tsFile = inventory.files.find((file) => file.relativePath === "a.ts");
  assert.ok(tsFile);
  assert.equal(tsFile?.language, "typescript");
  assert.equal((tsFile?.lineCount ?? 0) >= 1, true);
});

test("extractTsJsSymbolInfo extracts symbols imports exports", () => {
  const source = `
import { helper } from "./utils";
export function createPlan() {}
const localValue = 1;
`;
  const info = extractTsJsSymbolInfo(source);
  assert.equal(info.imports.includes("./utils"), true);
  assert.equal(info.symbols.includes("createPlan"), true);
  assert.equal(info.exports.includes("createPlan"), true);
});

test("repo-intelligence queries return related and symbol files", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "repo-intel-query-"));
  await fs.writeFile(path.join(repoPath, "entry.ts"), 'import { shared } from "./shared";\nexport function createPlan() { return shared(); }\n', "utf8");
  await fs.writeFile(path.join(repoPath, "shared.ts"), "export function shared() { return 1; }\n", "utf8");
  await fs.writeFile(path.join(repoPath, "notes.md"), "createPlan appears here.\n", "utf8");

  const inventory = await buildRepoInventory({ repoPath, maxFiles: 20 });
  const service = new RepoIntelligenceService(inventory);

  const byName = service.findFilesByPathOrName("entry", 5);
  assert.equal(byName.length > 0, true);

  const bySymbol = service.findFilesMentioningSymbol("createPlan", 5);
  assert.equal(bySymbol.length > 0, true);

  const related = service.findLikelyRelatedFiles(path.join(repoPath, "entry.ts"), 5);
  assert.equal(related.some((file) => file.relativePath === "shared.ts"), true);

  const symbolInfo = service.getFileSymbolInfo(path.join(repoPath, "entry.ts"));
  assert.equal(symbolInfo?.symbols.includes("createPlan"), true);
});
