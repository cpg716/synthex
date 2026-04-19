import { cleanLlmJsonResponse, extractFirstJsonObject } from "@synthex/shared";
import type { PatchPreview, TaskPlan } from "@synthex/shared";
import { LMStudioClient } from "@synthex/lmstudio";

export interface GeneratePatchPreviewInput {
  task: string;
  entryFile: string;
  fileContents: string;
  plan: TaskPlan;
  repoIntelligenceContext?: string;
  languageHintContext?: string;
  grepContext?: string;
  additionalFileContext?: string;
  contextSources?: string[];
  targetedRefinementContext?: string;
  client: LMStudioClient;
}

export interface PatchParseResult {
  cleaned: string;
  extracted: string | null;
  extractionSucceeded: boolean;
  patch: PatchPreview | null;
  error: string | null;
}

const MAX_SNIPPET_LENGTH = 4000;

function clampConfidence(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }

  return Math.min(1, Math.max(0, value));
}

function normalizeSnippet(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }

  if (value.length <= MAX_SNIPPET_LENGTH) {
    return value;
  }

  return value.slice(0, MAX_SNIPPET_LENGTH);
}

function normalizePatchPreview(patch: PatchPreview): PatchPreview {
  const beforeSnippet = normalizeSnippet(patch.beforeSnippet);
  const afterSnippet = normalizeSnippet(patch.afterSnippet);
  const beforeLines = beforeSnippet ? beforeSnippet.split("\n").length : 0;
  const afterLines = afterSnippet ? afterSnippet.split("\n").length : 0;

  return {
    ...patch,
    beforeSnippet,
    afterSnippet,
    confidence: clampConfidence(patch.confidence),
    diffMetadata: {
      beforeLength: beforeSnippet.length,
      afterLength: afterSnippet.length,
      beforeLines,
      afterLines,
      lineDelta: afterLines - beforeLines
    }
  };
}

function isPatchPreview(value: unknown): value is PatchPreview {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const patch = value as Record<string, unknown>;
  return (
    typeof patch.filePath === "string" &&
    typeof patch.beforeSnippet === "string" &&
    typeof patch.afterSnippet === "string" &&
    typeof patch.rationale === "string" &&
    typeof patch.confidence === "number" &&
    Number.isFinite(patch.confidence)
  );
}

function tryParsePatchPreview(input: string): { patch: PatchPreview | null; error: string | null } {
  try {
    const parsed = JSON.parse(input) as unknown;
    if (!isPatchPreview(parsed)) {
      return { patch: null, error: "Parsed JSON does not match PatchPreview shape." };
    }

    return { patch: normalizePatchPreview(parsed), error: null };
  } catch (error) {
    return { patch: null, error: error instanceof Error ? error.message : "Unknown parse error." };
  }
}

export function parsePatchResponse(raw: string): PatchParseResult {
  const cleaned = cleanLlmJsonResponse(raw);

  const direct = tryParsePatchPreview(cleaned);
  if (direct.patch) {
    return {
      cleaned,
      extracted: cleaned,
      extractionSucceeded: true,
      patch: direct.patch,
      error: null
    };
  }

  const extracted = extractFirstJsonObject(cleaned);
  if (!extracted) {
    return {
      cleaned,
      extracted: null,
      extractionSucceeded: false,
      patch: null,
      error: direct.error
    };
  }

  const fromExtracted = tryParsePatchPreview(extracted);
  return {
    cleaned,
    extracted,
    extractionSucceeded: fromExtracted.patch !== null,
    patch: fromExtracted.patch,
    error: fromExtracted.error
  };
}

function createFallbackPatchPreview(input: GeneratePatchPreviewInput): PatchPreview {
  const before = input.fileContents.slice(0, 320);

  return normalizePatchPreview({
    filePath: input.entryFile,
    beforeSnippet: before,
    afterSnippet: before,
    rationale: "Patch preview generation failed; returning a safe unchanged snippet fallback.",
    confidence: 0.1
  });
}

export async function generatePatchPreview(input: GeneratePatchPreviewInput): Promise<PatchPreview> {
  const repoIntelligenceContext = input.repoIntelligenceContext ?? "No repo-intelligence context.";
  const languageHintContext = input.languageHintContext ?? "No language-intelligence hints.";
  const grepContext = input.grepContext ?? "No grep_search results.";
  const additionalFileContext = input.additionalFileContext ?? "No additional file context.";
  const contextSources = input.contextSources?.length ? input.contextSources.join(", ") : input.entryFile;
  const targetedRefinementContext = input.targetedRefinementContext ?? "No targeted refinement evidence.";

  const prompt = `
You are generating a patch preview for a coding agent.

Output rules:
- Return ONLY valid JSON.
- Do not use markdown.
- Do not use code fences.
- Do not include commentary.
- Do not include <think> tags.
- Do not include prose before or after the JSON.

Return this exact JSON shape:
{
  "filePath": string,
  "beforeSnippet": string,
  "afterSnippet": string,
  "rationale": string,
  "confidence": number
}

Scope rules:
- Keep the proposed patch preview small and focused.
- Prefer a minimal improvement.
- Do not rewrite the full file unless absolutely necessary.
- Use snippets, not full-file content.

Task:
${input.task}

Planner summary:
${input.plan.summary}

Planner steps:
${input.plan.steps.join("\n")}

Entry file:
${input.entryFile}

Current file contents:
${input.fileContents}

Execution context sources:
${contextSources}

Repo-intelligence context:
${repoIntelligenceContext}

Language-intelligence hints:
${languageHintContext}

Optional grep_search context:
${grepContext}

Optional additional file context:
${additionalFileContext}

Targeted refinement evidence:
${targetedRefinementContext}
`.trim();

  let raw = "";
  try {
    raw = await input.client.chat(prompt);
  } catch (error) {
    console.warn("[patch-preview] patch generation request failed, using fallback", {
      error: error instanceof Error ? error.message : "Unknown request error."
    });
    console.info("[patch-preview] fallback used", { fallbackUsed: true });
    return createFallbackPatchPreview(input);
  }

  console.info("[patch-preview] raw patch response received", { rawResponse: raw });

  const parsed = parsePatchResponse(raw);
  console.info("[patch-preview] cleaned patch response", { cleanedResponse: parsed.cleaned });
  console.info("[patch-preview] json extraction status", {
    extractionSucceeded: parsed.extractionSucceeded
  });

  if (parsed.patch) {
    console.info("[patch-preview] fallback used", { fallbackUsed: false });
    return parsed.patch;
  }

  console.warn("[patch-preview] patch parsing failed, using fallback", {
    error: parsed.error,
    extractedJson: parsed.extracted
  });
  console.info("[patch-preview] fallback used", { fallbackUsed: true });
  return createFallbackPatchPreview(input);
}
