import type { TaskPlan } from "@local-cursor/shared";
import { cleanLlmJsonResponse, extractFirstJsonObject } from "@local-cursor/shared";

export interface PlannerParseResult {
  cleaned: string;
  extracted: string | null;
  extractionSucceeded: boolean;
  plan: TaskPlan | null;
  error: string | null;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function clampConfidence(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }

  return Math.min(1, Math.max(0, value));
}

function normalizeTaskPlan(plan: TaskPlan): TaskPlan {
  return {
    ...plan,
    confidence: clampConfidence(plan.confidence)
  };
}

export function isTaskPlan(value: unknown): value is TaskPlan {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const plan = value as Record<string, unknown>;

  return (
    typeof plan.summary === "string" &&
    isStringArray(plan.assumptions) &&
    isStringArray(plan.candidateFiles) &&
    isStringArray(plan.steps) &&
    isStringArray(plan.risks) &&
    typeof plan.confidence === "number" &&
    Number.isFinite(plan.confidence)
  );
}

function tryParseTaskPlan(input: string): { plan: TaskPlan | null; error: string | null } {
  try {
    const parsed = JSON.parse(input) as unknown;
    if (!isTaskPlan(parsed)) {
      return { plan: null, error: "Parsed JSON does not match TaskPlan shape." };
    }

    return { plan: normalizeTaskPlan(parsed), error: null };
  } catch (error) {
    return { plan: null, error: error instanceof Error ? error.message : "Unknown parse error." };
  }
}

export function parsePlannerResponse(raw: string): PlannerParseResult {
  const cleaned = cleanLlmJsonResponse(raw);

  const direct = tryParseTaskPlan(cleaned);
  if (direct.plan) {
    return {
      cleaned,
      extracted: cleaned,
      extractionSucceeded: true,
      plan: direct.plan,
      error: null
    };
  }

  const extracted = extractFirstJsonObject(cleaned);
  if (!extracted) {
    return {
      cleaned,
      extracted: null,
      extractionSucceeded: false,
      plan: null,
      error: direct.error
    };
  }

  const fromExtracted = tryParseTaskPlan(extracted);
  return {
    cleaned,
    extracted,
    extractionSucceeded: fromExtracted.plan !== null,
    plan: fromExtracted.plan,
    error: fromExtracted.error
  };
}
