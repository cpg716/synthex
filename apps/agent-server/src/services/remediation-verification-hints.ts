import { promises as fs } from "node:fs";
import path from "node:path";
import { LightweightLanguageIntelligenceService } from "@synthex/language-intelligence";
import { buildRepoInventory, RepoIntelligenceService, type RepoFileMetadata } from "@synthex/repo-index";
import type { BrowserVerificationInput, PatchRemediationVerificationHints } from "@synthex/shared";

const MAX_HINT_REPO_FILES = 400;
const MAX_HINT_RELATED_FILES = 3;

interface WorkspacePackageInfo {
  relativePath: string;
  packageName: string | null;
  scripts: Record<string, string>;
}

export interface DerivedRemediationVerificationSelection {
  selectedVerificationHints: PatchRemediationVerificationHints;
  terminalCommand: string | null;
  browserInput: BrowserVerificationInput | null;
  selectionReason: string;
}

function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, maxLength - 3)}...`;
}

function quoteShell(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function isUiLikeFile(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return lower.endsWith(".tsx")
    || lower.endsWith(".jsx")
    || lower.includes("/component")
    || lower.includes("/components/")
    || lower.includes("/pages/")
    || lower.includes("/app/")
    || lower.includes("/routes/")
    || lower.includes("/views/")
    || lower.includes("/screens/")
    || lower.includes("/ui/")
    || lower.includes("modal")
    || lower.includes("dialog")
    || lower.includes("panel")
    || lower.includes("button")
    || lower.includes("card");
}

export function buildFocusedVerificationCommand(
  template: string | undefined,
  repoPath: string,
  filePath: string
): string | null {
  if (!template || !template.includes("{filePath}")) {
    return null;
  }
  const relativeFilePath = path.relative(repoPath, filePath) || path.basename(filePath);
  return template
    .replaceAll("{filePath}", filePath)
    .replaceAll("{relativeFilePath}", relativeFilePath)
    .replaceAll("{fileName}", path.basename(filePath));
}

async function findNearestWorkspacePackage(
  repoPath: string,
  filePath: string
): Promise<WorkspacePackageInfo | null> {
  let current = path.dirname(filePath);
  const resolvedRepoPath = path.resolve(repoPath);
  while (current.startsWith(resolvedRepoPath)) {
    const packageJsonPath = path.join(current, "package.json");
    try {
      const raw = await fs.readFile(packageJsonPath, "utf8");
      const parsed = JSON.parse(raw) as {
        name?: string;
        scripts?: Record<string, string>;
      };
      return {
        relativePath: path.relative(resolvedRepoPath, current),
        packageName: typeof parsed.name === "string" ? parsed.name : null,
        scripts: parsed.scripts ?? {}
      };
    } catch {
      // Keep walking upward until repo root.
    }
    if (current === resolvedRepoPath) {
      break;
    }
    current = path.dirname(current);
  }
  return null;
}

function buildWorkspaceScriptCommand(
  repoPath: string,
  workspace: WorkspacePackageInfo,
  scriptName: string
): string | null {
  if (!workspace.scripts[scriptName]) {
    return null;
  }
  if (!workspace.relativePath) {
    return `npm run ${scriptName}`;
  }
  const absoluteWorkspace = path.join(repoPath, workspace.relativePath);
  return `npm --prefix ${quoteShell(absoluteWorkspace)} run ${scriptName}`;
}

function dedupeStrings(values: string[]): string[] {
  return Array.from(new Set(values.filter((value) => value.trim().length > 0)));
}

function toCompactRelative(repoPath: string, filePath: string): string {
  const relative = path.relative(repoPath, filePath);
  return relative && !relative.startsWith("..") ? relative : filePath;
}

function collectUiSignals(file: RepoFileMetadata | null): string[] {
  if (!file) {
    return [];
  }
  const signals: string[] = [];
  if (isUiLikeFile(file.path) || isUiLikeFile(file.relativePath)) {
    signals.push("ui-path");
  }
  if (file.extension === ".tsx" || file.extension === ".jsx") {
    signals.push("jsx-extension");
  }
  if (file.imports.some((item) =>
    item.includes("react")
    || item.includes("next/")
    || item.includes("react-router")
    || item.includes("@radix-ui")
    || item.includes("@headlessui")
  )) {
    signals.push("ui-imports");
  }
  return signals;
}

function selectRelatedFiles(
  repoPath: string,
  languageService: LightweightLanguageIntelligenceService,
  repoService: RepoIntelligenceService,
  file: RepoFileMetadata | null
): string[] {
  if (!file) {
    return [];
  }

  const related = repoService.findLikelyRelatedFiles(file.path, MAX_HINT_RELATED_FILES + 2);
  const ranked = languageService
    .rankFileRelevance(repoService.getInventory(), file.path, related)
    .slice(0, MAX_HINT_RELATED_FILES)
    .map((item) => toCompactRelative(repoPath, item.filePath));

  const primarySymbol = file.exports[0] ?? file.symbols[0];
  const symbolMatches = primarySymbol
    ? repoService.findFilesMentioningSymbol(primarySymbol, MAX_HINT_RELATED_FILES + 1)
      .filter((item) => item.path !== file.path)
      .slice(0, MAX_HINT_RELATED_FILES)
      .map((item) => toCompactRelative(repoPath, item.path))
    : [];

  return dedupeStrings([...ranked, ...symbolMatches]).slice(0, MAX_HINT_RELATED_FILES);
}

export async function deriveRemediationVerificationSelection(input: {
  repoPath: string;
  filePath: string;
  defaultVerificationCommand?: string;
  defaultBrowserVerification?: BrowserVerificationInput | null;
}): Promise<DerivedRemediationVerificationSelection> {
  const inventory = await buildRepoInventory({
    repoPath: input.repoPath,
    maxFiles: MAX_HINT_REPO_FILES
  });
  const repoService = new RepoIntelligenceService(inventory);
  const languageService = new LightweightLanguageIntelligenceService();
  const file = repoService.getFileMetadata(input.filePath);
  const workspace = await findNearestWorkspacePackage(input.repoPath, input.filePath);
  const focusedCommand = buildFocusedVerificationCommand(
    input.defaultVerificationCommand,
    input.repoPath,
    input.filePath
  );
  const isTestFile = /\.(test|spec)\.[cm]?[jt]sx?$/i.test(input.filePath);
  const uiSignals = collectUiSignals(file);
  const relatedFiles = selectRelatedFiles(input.repoPath, languageService, repoService, file);
  const importExportHints = file ? languageService.getImportExportHints(file) : [];
  const diagnosticsSummary = languageService.getDiagnosticsSummary(input.filePath);

  const likelyTestCommand = workspace ? buildWorkspaceScriptCommand(input.repoPath, workspace, "test") : null;
  const likelyLintCommand = workspace ? buildWorkspaceScriptCommand(input.repoPath, workspace, "lint") : null;
  const likelyTypecheckCommand = workspace ? buildWorkspaceScriptCommand(input.repoPath, workspace, "typecheck") : null;
  const likelyBuildCommand = workspace ? buildWorkspaceScriptCommand(input.repoPath, workspace, "build") : null;

  const selectedTerminalCommand = focusedCommand
    ?? (isTestFile && likelyTestCommand
      ? likelyTestCommand
      : likelyTypecheckCommand
        ?? ((!uiSignals.length && likelyTestCommand) ? likelyTestCommand : null)
        ?? likelyBuildCommand
        ?? null);

  const browserPreferred = Boolean(input.defaultBrowserVerification && uiSignals.length > 0);
  const suggestedModes: Array<"terminal" | "browser"> = [];
  if (browserPreferred) {
    suggestedModes.push("browser");
  }
  if (selectedTerminalCommand) {
    suggestedModes.push("terminal");
  }

  const rationale = dedupeStrings([
    file ? `language=${file.language}` : "language=unknown",
    workspace?.relativePath ? `workspace=${workspace.relativePath}` : "",
    workspace?.packageName ? `package=${workspace.packageName}` : "",
    focusedCommand ? "default-placeholder-command" : "",
    isTestFile && likelyTestCommand ? "test-file-with-workspace-test-script" : "",
    likelyTypecheckCommand ? "workspace-typecheck-script" : "",
    likelyLintCommand ? "workspace-lint-script" : "",
    likelyBuildCommand ? "workspace-build-script" : "",
    ...uiSignals,
    ...importExportHints,
    diagnosticsSummary.errors > 0 ? `diagnostic-errors=${diagnosticsSummary.errors}` : "",
    diagnosticsSummary.warnings > 0 ? `diagnostic-warnings=${diagnosticsSummary.warnings}` : "",
    relatedFiles.length > 0 ? `related-files=${relatedFiles.length}` : ""
  ]).slice(0, 6);

  const confidence = Math.max(
    0.2,
    Math.min(
      0.95,
      0.3
      + (file ? 0.15 : 0)
      + (workspace ? 0.2 : 0)
      + (selectedTerminalCommand ? 0.15 : 0)
      + (browserPreferred ? 0.2 : 0)
      + (relatedFiles.length > 0 ? 0.1 : 0)
    )
  );

  const hintSummary = suggestedModes.length === 0
    ? `No strong file-scoped verification hint was found for ${path.basename(input.filePath)}.`
    : browserPreferred
      ? `Browser verification is preferred for ${path.basename(input.filePath)}${selectedTerminalCommand ? ", with a bounded terminal fallback available." : "."}`
      : `Terminal verification is preferred for ${path.basename(input.filePath)}.`;

  const selectionReason = suggestedModes.length === 0
    ? "No placeholder-based command, workspace script target, or UI/browser signal produced a bounded file-scoped verification path."
    : browserPreferred
      ? `Chose browser verification first because ${path.basename(input.filePath)} looks UI-related${workspace?.relativePath ? ` inside ${workspace.relativePath}` : ""}${selectedTerminalCommand ? "; terminal verification remains available from workspace tooling hints." : "."}`
      : `Chose terminal verification because ${path.basename(input.filePath)} maps to ${workspace?.relativePath ?? "the current workspace"} and exposes a bounded verification script.`;

  return {
    selectedVerificationHints: {
      filePath: input.filePath,
      fileLanguage: file?.language ?? "unknown",
      workspaceScope: workspace?.relativePath || null,
      suggestedModes,
      uiVerificationPreference: browserPreferred
        ? "browser_preferred"
        : selectedTerminalCommand
          ? "terminal_preferred"
          : "not_suggested",
      likelyTestCommand,
      likelyLintCommand,
      likelyTypecheckCommand,
      selectedTerminalCommand,
      relatedFiles,
      confidence,
      summary: truncateText(hintSummary, 220),
      rationale: rationale.slice(0, 6),
      source: "patch-remediation-verification-hints-v1"
    },
    terminalCommand: selectedTerminalCommand,
    browserInput: browserPreferred ? input.defaultBrowserVerification ?? null : null,
    selectionReason: truncateText(selectionReason, 220)
  };
}
