import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { BrowserVerificationResult, PatchPreview, VerificationResult } from "@synthex/shared";
import { buildVerificationAwareRefinementInput } from "./refinement-inputs.js";

function createVerificationResult(command: string, stderr: string): VerificationResult {
  return {
    command,
    cwd: "/tmp",
    stdout: "",
    stderr,
    exitCode: 1,
    timedOut: false,
    success: false,
    summary: "Verification failed.",
    trace: {
      traceId: "verify-trace",
      action: "run_terminal_verification",
      outputTruncated: false,
      durationMs: 12
    }
  };
}

function createBrowserVerificationResult(): BrowserVerificationResult {
  return {
    url: "http://localhost:3000",
    finalUrl: "http://localhost:3000",
    status: 500,
    success: false,
    title: "Settings",
    pageStateSummary: "Save changes button is missing.",
    pageState: {
      headings: ["Settings"],
      links: ["Profile"],
      textSnippet: "Save changes failed."
    },
    error: "Save changes failed.",
    trace: {
      traceId: "browser-trace",
      action: "run_browser_verification",
      outputTruncated: false,
      durationMs: 18
    }
  };
}

test("buildVerificationAwareRefinementInput localizes terminal failures to file ranges", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "refine-localize-terminal-"));
  const entryFile = path.join(repoPath, "auth.ts");
  await fs.writeFile(entryFile, [
    "export function login() {",
    "  const user = null;",
    "  return user.name;",
    "}"
  ].join("\n"), "utf8");

  const bundle = await buildVerificationAwareRefinementInput({
    workflow: "bugfix",
    repoPath,
    entryFile,
    reasonKind: "terminal_verification_failed",
    verificationResult: createVerificationResult("pnpm test", `${entryFile}:3:15 Cannot read properties of null`)
  });

  assert.ok(bundle);
  assert.equal(bundle.localizedTargets.length > 0, true);
  assert.equal(bundle.localizedTargets[0]?.filePath, entryFile);
  assert.equal(bundle.selectedRanges[0]?.startLine, 3);
  assert.equal(bundle.localizationSummary.includes("auth.ts"), true);
});

test("buildVerificationAwareRefinementInput localizes browser failures to ui snippets", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "refine-localize-browser-"));
  const entryFile = path.join(repoPath, "settings.tsx");
  await fs.writeFile(entryFile, [
    "export function Settings() {",
    "  return <button>Save changes</button>;",
    "}"
  ].join("\n"), "utf8");

  const bundle = await buildVerificationAwareRefinementInput({
    workflow: "bugfix",
    repoPath,
    entryFile,
    reasonKind: "browser_verification_failed",
    browserVerificationResult: createBrowserVerificationResult(),
    patchPreview: {
      filePath: entryFile,
      beforeSnippet: "return <button>Save changes</button>;",
      afterSnippet: "return <button>Save changes</button>;",
      rationale: "UI patch under review.",
      confidence: 0.7
    }
  });

  assert.ok(bundle);
  assert.equal(bundle.localizedTargets.some((target) => target.filePath === entryFile), true);
  assert.equal(bundle.selectedSnippets.some((snippet) => snippet.snippet.includes("Save changes")), true);
  assert.equal(bundle.evidenceToSnippetLinks.some((link) => link.evidenceKind === "browser_verification"), true);
});

test("buildVerificationAwareRefinementInput localizes weak previews from patch snippets", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "refine-localize-preview-"));
  const entryFile = path.join(repoPath, "parse.ts");
  await fs.writeFile(entryFile, [
    "export function parseValue(input: string) {",
    "  return Number.parseInt(input, 10);",
    "}"
  ].join("\n"), "utf8");

  const patchPreview: PatchPreview = {
    filePath: entryFile,
    beforeSnippet: "return Number.parseInt(input, 10);",
    afterSnippet: "return Number.parseInt(input, 10);",
    rationale: "Patch preview generation failed; returning a safe unchanged snippet fallback.",
    confidence: 0.1,
    diffMetadata: {
      beforeLength: 33,
      afterLength: 33,
      beforeLines: 1,
      afterLines: 1,
      lineDelta: 0
    }
  };

  const bundle = await buildVerificationAwareRefinementInput({
    workflow: "bugfix",
    repoPath,
    entryFile,
    reasonKind: "weak_patch_preview",
    patchPreview
  });

  assert.ok(bundle);
  assert.equal(bundle.localizedTargets[0]?.filePath, entryFile);
  assert.equal(bundle.selectedRanges[0]?.startLine, 2);
  assert.equal(bundle.localizationSummary.includes("parse.ts"), true);
});

test("buildVerificationAwareRefinementInput keeps localized snippets bounded", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "refine-localize-bounded-"));
  const entryFile = path.join(repoPath, "huge.ts");
  const longLine = "x".repeat(600);
  await fs.writeFile(entryFile, Array.from({ length: 20 }, (_, index) => `export const value${index} = "${longLine}";`).join("\n"), "utf8");

  const stderr = Array.from({ length: 8 }, (_, index) => `${entryFile}:${index + 1}:5 failing line ${index}`).join("\n");
  const bundle = await buildVerificationAwareRefinementInput({
    workflow: "bugfix",
    repoPath,
    entryFile,
    reasonKind: "terminal_verification_failed",
    verificationResult: createVerificationResult("pnpm test", stderr)
  });

  assert.ok(bundle);
  assert.equal(bundle.localizedTargets.length <= 3, true);
  assert.equal(bundle.selectedSnippets.every((snippet) => snippet.snippet.length <= 240), true);
  assert.equal(bundle.evidenceToSnippetLinks.length <= 6, true);
});
