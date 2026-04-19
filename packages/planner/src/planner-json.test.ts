import assert from "node:assert/strict";
import test from "node:test";
import { parsePlannerResponse } from "./planner-json.js";

const planObject = {
  summary: "Improve parser reliability",
  assumptions: ["Model may include wrappers"],
  candidateFiles: ["/tmp/file.ts"],
  steps: ["Parse response"],
  risks: ["Malformed JSON"],
  confidence: 1.4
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
  test(`parsePlannerResponse handles ${mode} JSON`, () => {
    const raw = wrapJson(JSON.stringify(planObject), mode);
    const parsed = parsePlannerResponse(raw);

    assert.equal(parsed.extractionSucceeded, true);
    assert.ok(parsed.plan);
    assert.equal(parsed.plan?.summary, planObject.summary);
    assert.equal(parsed.plan?.confidence, 1);
  });
}
