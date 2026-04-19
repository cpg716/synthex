import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { grepSearchTool } from "./grep-search.js";

const repoRoot = path.resolve(import.meta.dirname, "../../../../");

test("grepSearchTool returns matches for known symbol", async () => {
  const result = await grepSearchTool({
    query: "createPlan",
    path: path.join(repoRoot, "packages/planner/src"),
    maxResults: 5
  });

  assert.equal(result.query, "createPlan");
  assert.equal(result.matches.length > 0, true);
  assert.equal(result.filePaths.length > 0, true);
});

test("grepSearchTool handles empty query safely", async () => {
  const result = await grepSearchTool({
    query: "   ",
    path: repoRoot,
    maxResults: 5
  });

  assert.equal(result.matches.length, 0);
  assert.equal(result.filePaths.length, 0);
});
