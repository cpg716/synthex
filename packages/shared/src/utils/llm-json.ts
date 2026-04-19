export function stripThinkBlocks(input: string): string {
  return input.replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, "");
}

export function stripMarkdownFences(input: string): string {
  return input
    .replace(/```(?:json)?\s*/gi, "")
    .replace(/```/g, "");
}

export function cleanLlmJsonResponse(input: string): string {
  return stripMarkdownFences(stripThinkBlocks(input)).trim();
}

export function extractFirstJsonObject(input: string): string | null {
  const start = input.indexOf("{");
  if (start < 0) {
    return null;
  }

  let depth = 0;
  let inString = false;
  let escaping = false;

  for (let i = start; i < input.length; i += 1) {
    const char = input[i];
    if (char === undefined) {
      break;
    }

    if (inString) {
      if (escaping) {
        escaping = false;
        continue;
      }

      if (char === "\\") {
        escaping = true;
        continue;
      }

      if (char === "\"") {
        inString = false;
      }

      continue;
    }

    if (char === "\"") {
      inString = true;
      continue;
    }

    if (char === "{") {
      depth += 1;
      continue;
    }

    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return input.slice(start, i + 1);
      }
    }
  }

  return null;
}
