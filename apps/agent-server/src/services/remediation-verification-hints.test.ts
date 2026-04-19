import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { deriveRemediationVerificationSelection } from "./remediation-verification-hints.js";

test("TS/JS files derive focused terminal verification hints from workspace scripts", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "remediation-hints-terminal-"));
  const workspacePath = path.join(repoPath, "apps", "worker");
  const filePath = path.join(workspacePath, "src", "service.ts");
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(path.join(workspacePath, "package.json"), JSON.stringify({
    name: "@demo/worker",
    scripts: {
      typecheck: "node ./scripts/typecheck.js",
      lint: "node ./scripts/lint.js",
      test: "node ./scripts/test.js"
    }
  }, null, 2));
  await fs.writeFile(filePath, "import { helper } from './helper';\nexport const service = helper;\n", "utf8");
  await fs.writeFile(path.join(workspacePath, "src", "helper.ts"), "export const helper = 1;\n", "utf8");

  const selection = await deriveRemediationVerificationSelection({
    repoPath,
    filePath
  });

  assert.deepEqual(selection.selectedVerificationHints.suggestedModes, ["terminal"]);
  assert.equal(selection.selectedVerificationHints.uiVerificationPreference, "terminal_preferred");
  assert.match(selection.terminalCommand ?? "", /npm --prefix .*apps\/worker.* run typecheck/);
  assert.equal(selection.selectedVerificationHints.workspaceScope, "apps/worker");
  assert.equal(selection.selectedVerificationHints.relatedFiles.includes("apps/worker/src/helper.ts"), true);
});

test("UI/component files prefer browser verification hints when a focused browser target exists", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "remediation-hints-browser-"));
  const workspacePath = path.join(repoPath, "apps", "web");
  const filePath = path.join(workspacePath, "src", "components", "Button.tsx");
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(path.join(workspacePath, "package.json"), JSON.stringify({
    name: "@demo/web",
    scripts: {
      build: "node ./scripts/build.js"
    }
  }, null, 2));
  await fs.writeFile(filePath, "import React from 'react';\nexport function Button() { return <button>Save</button>; }\n", "utf8");

  const selection = await deriveRemediationVerificationSelection({
    repoPath,
    filePath,
    defaultBrowserVerification: {
      url: "http://127.0.0.1:5312"
    }
  });

  assert.equal(selection.browserInput?.url, "http://127.0.0.1:5312");
  assert.equal(selection.selectedVerificationHints.suggestedModes[0], "browser");
  assert.equal(selection.selectedVerificationHints.uiVerificationPreference, "browser_preferred");
  assert.match(selection.selectionReason, /browser verification first/i);
});

test("weak file hints fall back safely without inventing a focused verification path", async () => {
  const repoPath = await fs.mkdtemp(path.join(os.tmpdir(), "remediation-hints-fallback-"));
  const filePath = path.join(repoPath, "notes.md");
  await fs.writeFile(filePath, "# Notes\n\nNothing special here.\n", "utf8");

  const selection = await deriveRemediationVerificationSelection({
    repoPath,
    filePath
  });

  assert.deepEqual(selection.selectedVerificationHints.suggestedModes, []);
  assert.equal(selection.terminalCommand, null);
  assert.equal(selection.browserInput, null);
  assert.match(selection.selectedVerificationHints.summary, /No strong file-scoped verification hint/i);
});
