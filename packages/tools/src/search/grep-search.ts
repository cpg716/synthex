import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const DEFAULT_MAX_RESULTS = 20;
const MAX_ALLOWED_RESULTS = 50;
const MAX_LINE_TEXT_LENGTH = 240;
const MAX_QUERY_LENGTH = 120;

export interface GrepSearchMatch {
  filePath: string;
  lineNumber: number;
  lineText: string;
}

export interface GrepSearchInput {
  query: string;
  path?: string;
  maxResults?: number;
}

export interface GrepSearchResult {
  query: string;
  path: string;
  filePaths: string[];
  matches: GrepSearchMatch[];
}

function sanitizeQuery(query: string): string {
  return query
    .replace(/\u0000/g, "")
    .replace(/\r?\n/g, " ")
    .trim()
    .slice(0, MAX_QUERY_LENGTH);
}

function clampMaxResults(maxResults?: number): number {
  if (typeof maxResults !== "number" || !Number.isFinite(maxResults)) {
    return DEFAULT_MAX_RESULTS;
  }

  const bounded = Math.floor(maxResults);
  if (bounded < 1) {
    return 1;
  }

  return Math.min(MAX_ALLOWED_RESULTS, bounded);
}

function normalizeLineText(value: string): string {
  if (value.length <= MAX_LINE_TEXT_LENGTH) {
    return value;
  }

  return value.slice(0, MAX_LINE_TEXT_LENGTH);
}

function parseRgOutput(stdout: string, maxResults: number): GrepSearchMatch[] {
  const lines = stdout.split("\n");
  const matches: GrepSearchMatch[] = [];

  for (const line of lines) {
    if (!line.trim()) {
      continue;
    }

    const parsed = line.match(/^(.*?):(\d+):(.*)$/);
    if (!parsed) {
      continue;
    }

    const filePath = parsed[1];
    const lineNumberRaw = parsed[2];
    const lineTextRaw = parsed[3];
    if (!filePath || !lineNumberRaw || lineTextRaw === undefined) {
      continue;
    }

    matches.push({
      filePath,
      lineNumber: Number(lineNumberRaw),
      lineText: normalizeLineText(lineTextRaw)
    });

    if (matches.length >= maxResults) {
      break;
    }
  }

  return matches;
}

async function runWithRg(query: string, path: string, maxResults: number): Promise<GrepSearchMatch[]> {
  const args = [
    "--line-number",
    "--with-filename",
    "--no-heading",
    "--color",
    "never",
    "--max-count",
    String(maxResults),
    query,
    path
  ];

  try {
    const { stdout } = await execFileAsync("rg", args, { maxBuffer: 1024 * 1024 * 8 });
    return parseRgOutput(stdout, maxResults);
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code === 1) {
      return [];
    }

    throw error;
  }
}

async function runWithGrep(query: string, path: string, maxResults: number): Promise<GrepSearchMatch[]> {
  const args = ["-R", "-n", "--", query, path];
  try {
    const { stdout } = await execFileAsync("grep", args, { maxBuffer: 1024 * 1024 * 8 });
    return parseRgOutput(stdout, maxResults);
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code === 1) {
      return [];
    }

    throw error;
  }
}

export async function grepSearchTool(input: GrepSearchInput): Promise<GrepSearchResult> {
  const query = sanitizeQuery(input.query);
  const path = input.path?.trim() || process.cwd();
  const maxResults = clampMaxResults(input.maxResults);

  if (!query) {
    console.info("[tools] grep_search called", { query, path, resultCount: 0 });
    return { query, path, filePaths: [], matches: [] };
  }

  let matches: GrepSearchMatch[];
  try {
    matches = await runWithRg(query, path, maxResults);
  } catch {
    matches = await runWithGrep(query, path, maxResults);
  }

  const filePaths = Array.from(new Set(matches.map((match) => match.filePath)));
  console.info("[tools] grep_search called", {
    query,
    path,
    resultCount: matches.length
  });

  return {
    query,
    path,
    filePaths,
    matches
  };
}
