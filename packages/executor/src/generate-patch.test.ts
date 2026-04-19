import assert from "node:assert/strict";
import test from "node:test";
import type { LMStudioClient } from "@local-cursor/lmstudio";
import type { TaskPlan } from "@local-cursor/shared";
import { generatePatchPreview, parsePatchResponse } from "./generate-patch.js";

const taskPlan: TaskPlan = {
  summary: "Small update",
  assumptions: ["Minimal edit"],
  candidateFiles: ["/tmp/file.ts"],
  steps: ["Adjust snippet"],
  risks: ["Model formatting"],
  confidence: 0.9
};

const patchObject = {
  filePath: "/tmp/file.ts",
  beforeSnippet: "before\n".repeat(1000),
  afterSnippet: "after\n".repeat(1000),
  rationale: "Small focused patch",
  confidence: -0.5
};

function wrapJson(rawJson: string, mode: "pure" | "fenced" | "think" | "noisy"): string {
  if (mode === "pure") {
    return rawJson;
  }

  if (mode === "fenced") {
    return `\`\`\`json\n${rawJson}\n\`\`\``;
  }

  if (mode === "think") {
    return `<think>internal reasoning</think>\n${rawJson}`;
  }

  return `Some wrapper text\n${rawJson}\nMore wrapper text`;
}

for (const mode of ["pure", "fenced", "think", "noisy"] as const) {
  test(`parsePatchResponse handles ${mode} JSON`, () => {
    const raw = wrapJson(JSON.stringify(patchObject), mode);
    const parsed = parsePatchResponse(raw);

    assert.equal(parsed.extractionSucceeded, true);
    assert.ok(parsed.patch);
    assert.equal(parsed.patch?.filePath, patchObject.filePath);
    assert.equal(parsed.patch?.confidence, 0);
    assert.equal(typeof parsed.patch?.beforeSnippet, "string");
    assert.equal(typeof parsed.patch?.afterSnippet, "string");
    assert.equal((parsed.patch?.beforeSnippet.length ?? 0) <= 4000, true);
    assert.equal((parsed.patch?.afterSnippet.length ?? 0) <= 4000, true);
    assert.equal(typeof parsed.patch?.diffMetadata?.lineDelta, "number");
  });
}

test("generatePatchPreview uses fallback on invalid response", async () => {
  const client = {
    chat: async () => "not valid json"
  } as unknown as LMStudioClient;

  const patch = await generatePatchPreview({
    task: "Improve file",
    entryFile: "/tmp/file.ts",
    fileContents: "const a = 1;\n",
    plan: taskPlan,
    client
  });

  assert.equal(patch.filePath, "/tmp/file.ts");
  assert.equal(patch.beforeSnippet, "const a = 1;\n");
  assert.equal(patch.afterSnippet, "const a = 1;\n");
  assert.equal(patch.confidence, 0.1);
  assert.equal(patch.diffMetadata?.lineDelta, 0);
});
