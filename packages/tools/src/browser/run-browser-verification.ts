export interface BrowserVerificationInput {
  url: string;
  timeoutMs?: number;
  maxContentChars?: number;
}

export interface BrowserVerificationResult {
  url: string;
  finalUrl: string;
  status: number | null;
  success: boolean;
  title: string | null;
  pageStateSummary: string;
  pageState: {
    headings: string[];
    links: string[];
    textSnippet: string;
  };
  error: string | null;
  trace: {
    traceId: string;
    action: string;
    outputTruncated: boolean;
    durationMs: number;
  };
}

export interface OpenPageInput {
  url: string;
  timeoutMs?: number;
  maxContentChars?: number;
}

export interface OpenPageResult {
  requestedUrl: string;
  finalUrl: string;
  status: number | null;
  ok: boolean;
  html: string;
  outputTruncated: boolean;
}

export interface InspectPageInput {
  finalUrl: string;
  status: number | null;
  html: string;
}

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_CONTENT_CHARS = 20_000;
const MAX_HEADING_COUNT = 5;
const MAX_LINK_COUNT = 5;
const MAX_SNIPPET_CHARS = 600;

function isLocalhostHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
}

function normalizeAndValidateUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid browser verification URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Browser verification URL must use http or https.");
  }
  if (!isLocalhostHost(parsed.hostname)) {
    throw new Error("Browser verification is restricted to localhost/dev-app URLs.");
  }

  return parsed;
}

function truncateText(value: string, maxChars: number): { text: string; truncated: boolean } {
  if (value.length <= maxChars) {
    return { text: value, truncated: false };
  }
  return { text: value.slice(0, maxChars), truncated: true };
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'");
}

function extractTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match?.[1]) {
    return null;
  }
  return decodeHtmlEntities(stripHtml(match[1])) || null;
}

function extractHeadings(html: string): string[] {
  const headings: string[] = [];
  const pattern = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let match: RegExpExecArray | null = pattern.exec(html);
  while (match && headings.length < MAX_HEADING_COUNT) {
    const text = decodeHtmlEntities(stripHtml(match[1] ?? ""));
    if (text) {
      headings.push(text);
    }
    match = pattern.exec(html);
  }
  return headings;
}

function extractLinks(html: string): string[] {
  const links: string[] = [];
  const pattern = /<a[^>]+href=["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null = pattern.exec(html);
  while (match && links.length < MAX_LINK_COUNT) {
    const link = (match[1] ?? "").trim();
    if (link) {
      links.push(link);
    }
    match = pattern.exec(html);
  }
  return links;
}

export async function openPage(input: OpenPageInput): Promise<OpenPageResult> {
  const parsedUrl = normalizeAndValidateUrl(input.url);
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxChars = input.maxContentChars ?? DEFAULT_MAX_CONTENT_CHARS;
  console.info("[tools] open_page called", { url: parsedUrl.toString(), timeoutMs, maxChars });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(parsedUrl.toString(), {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        Accept: "text/html,*/*"
      }
    });
    const rawHtml = await response.text();
    const truncated = truncateText(rawHtml, maxChars);
    return {
      requestedUrl: parsedUrl.toString(),
      finalUrl: response.url || parsedUrl.toString(),
      status: response.status,
      ok: response.ok,
      html: truncated.text,
      outputTruncated: truncated.truncated
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Browser verification timed out after ${timeoutMs}ms.`);
    }
    throw error instanceof Error ? error : new Error("Failed to open page.");
  } finally {
    clearTimeout(timeout);
  }
}

export function inspectPage(input: InspectPageInput): Omit<BrowserVerificationResult, "url" | "trace"> {
  const title = extractTitle(input.html);
  const headings = extractHeadings(input.html);
  const links = extractLinks(input.html);
  const text = stripHtml(input.html);
  const snippet = truncateText(text, MAX_SNIPPET_CHARS);
  const status = input.status;
  const success = status !== null && status >= 200 && status < 400;
  const firstHeading = headings[0] ? `first heading "${headings[0]}"` : "no headings";
  const firstLink = links[0] ? `first link "${links[0]}"` : "no links";
  const summary = [
    status === null ? "status unknown" : `status ${status}`,
    title ? `title "${title}"` : "title missing",
    `${headings.length} headings`,
    `${links.length} links`,
    firstHeading,
    firstLink
  ].join(", ");

  return {
    finalUrl: input.finalUrl,
    status,
    success,
    title,
    pageStateSummary: summary,
    pageState: {
      headings,
      links,
      textSnippet: snippet.text
    },
    error: null
  };
}

export async function runBrowserVerification(
  traceId: string,
  input: BrowserVerificationInput
): Promise<BrowserVerificationResult> {
  const startedAt = Date.now();
  console.info("[tools] run_browser_verification called", { traceId, url: input.url });
  try {
    const opened = await openPage({
      url: input.url,
      timeoutMs: input.timeoutMs,
      maxContentChars: input.maxContentChars
    });
    const inspected = inspectPage({
      finalUrl: opened.finalUrl,
      status: opened.status,
      html: opened.html,
      outputTruncated: opened.outputTruncated
    });

    const result: BrowserVerificationResult = {
      url: opened.requestedUrl,
      ...inspected,
      trace: {
        traceId,
        action: "run_browser_verification",
        outputTruncated: opened.outputTruncated || inspected.pageState.textSnippet.length >= MAX_SNIPPET_CHARS,
        durationMs: Date.now() - startedAt
      }
    };
    console.info("[tools] run_browser_verification outcome", {
      traceId,
      url: result.url,
      success: result.success,
      status: result.status
    });
    return result;
  } catch (error) {
    const parsedUrl = (() => {
      try {
        return normalizeAndValidateUrl(input.url).toString();
      } catch {
        return input.url;
      }
    })();

    const failed: BrowserVerificationResult = {
      url: parsedUrl,
      finalUrl: parsedUrl,
      status: null,
      success: false,
      title: null,
      pageStateSummary: "Browser verification failed before page inspection.",
      pageState: {
        headings: [],
        links: [],
        textSnippet: ""
      },
      error: error instanceof Error ? error.message : "Unknown browser verification error.",
      trace: {
        traceId,
        action: "run_browser_verification",
        outputTruncated: false,
        durationMs: Date.now() - startedAt
      }
    };
    console.info("[tools] run_browser_verification outcome", {
      traceId,
      url: failed.url,
      success: failed.success,
      status: failed.status,
      error: failed.error
    });
    return failed;
  }
}
