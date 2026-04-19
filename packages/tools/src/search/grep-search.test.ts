import assert from "node:assert/strict";
import test from "node:test";
import { grepSearchTool } from "./grep-search.js";

test("grepSearchTool returns matches for known symbol", async () => {
  const result = await grepSearchTool({
    query: "createPlan",
    path: "/Users/cpg/local-cursor/packages/planner/src",
    maxResults: 5
  });

  assert.equal(result.query, "createPlan");
  assert.equal(result.matches.length > 0, true);
  assert.equal(result.filePaths.length > 0, true);
});

test("grepSearchTool handles empty query safely", async () => {
  const result = await grepSearchTool({
    query: "   ",
    path: "/Users/cpg/local-cursor",
    maxResults: 5
  });

  assert.equal(result.matches.length, 0);
  assert.equal(result.filePaths.length, 0);
});
