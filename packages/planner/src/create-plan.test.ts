import assert from "node:assert/strict";
import test from "node:test";
import { LMStudioClient } from "@local-cursor/lmstudio";
import { createPlan } from "./create-plan.js";

test("createPlan falls back when response is invalid", async () => {
  const client = {
    chat: async () => "not valid json"
  } as unknown as LMStudioClient;

  const plan = await createPlan({
    task: "Test task",
    repoPath: "/tmp/repo",
    entryFile: "/tmp/repo/file.ts",
    fileContents: "const x = 1;",
    client
  });

  assert.equal(plan.summary, "Failed to parse planner JSON; returning fallback plan.");
  assert.equal(plan.confidence, 0.2);
});
