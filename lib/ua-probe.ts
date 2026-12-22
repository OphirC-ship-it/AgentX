import { detectChallenge } from "@/lib/html";
import { safeFetch, safeFetchOptional, type SafeFetchResult } from "@/lib/safe-fetch";
import type { DeclaredPolicy, ObservedHttp, UaProbeResult } from "@/lib/types";

export type LiveProbeTarget = {
  id: string;
  name: string;
  role: "training" | "search" | "user";
  robotsToken: string;
  userAgent: string;
};

export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const BROWSER_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";

export const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent": BROWSER_USER_AGENT,
  Accept: BROWSER_ACCEPT,
  "Accept-Language": "en-US,en;q=0.9",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Upgrade-Insecure-Requests": "1",
};

export const MARKDOWN_ACCEPT = "text/markdown, text/plain;q=0.9, text/html;q=0.8";

export const LIVE_UA_PROBES: LiveProbeTarget[] = [
  {
    id: "gptbot",
    name: "GPTBot",
    role: "training",
    robotsToken: "GPTBot",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
  },
  {
    id: "oai-searchbot",
    name: "OAI-SearchBot",
    role: "search",
    robotsToken: "OAI-SearchBot",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)",
  },
  {
    id: "chatgpt-user",
    name: "ChatGPT-User",
    role: "user",
    robotsToken: "ChatGPT-User",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ChatGPT-User/1.0; +https://openai.com/bot)",
  },
  {
    id: "claude-searchbot",
    name: "Claude-SearchBot",
    role: "search",
    robotsToken: "Claude-SearchBot",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +https://www.anthropic.com)",
  },
  {
    id: "claudebot",
    name: "ClaudeBot",
    role: "training",
    robotsToken: "ClaudeBot",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +https://www.anthropic.com)",
  },
  {
    id: "claude-user",
    name: "Claude-User",
    role: "user",
    robotsToken: "Claude-User",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +https://www.anthropic.com)",
  },
  {
    id: "perplexity-user",
    name: "Perplexity-User",
    role: "user",
    robotsToken: "Perplexity-User",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
  },
  {
    id: "perplexitybot",
    name: "PerplexityBot",
    role: "search",
    robotsToken: "PerplexityBot",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
  },
  {
    id: "google-extended",
    name: "Google-Extended",
    role: "training",
    robotsToken: "Google-Extended",
    userAgent: "Google-Extended",
  },
];

export const ACCESS_AGENT_TOKENS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
] as const;

export const TRAINING_AGENT_TOKENS = [
  "GPTBot",
  "ClaudeBot",
  "CCBot",
  "Meta-ExternalAgent",
  "Bytespider",
  "Applebot-Extended",
  "Google-Extended",
] as const;

const PROBE_TIMEOUT_MS = 4500;
const PROBE_MAX_BYTES = 2_000_000;
const PROBE_BATCH_SIZE = 4;

export async function fetchBrowserBaseline(url: string): Promise<SafeFetchResult> {
  return safeFetch(url, {
    timeoutMs: 8000,
    maxBytes: 2_000_000,
    accept: BROWSER_ACCEPT,
    headers: BROWSER_HEADERS,
  });
}

export async function probeUserAgents(
  url: string,
  baseline: { status: number; challenge: boolean },
): Promise<Record<string, UaProbeResult>> {
  const live = await runLiveUaProbes(url, baseline);
  return live.results;
}

export async function runLiveUaProbes(
  url: string,
  baseline: { status: number; challenge: boolean },
): Promise<{ results: Record<string, UaProbeResult>; responses: Record<string, SafeFetchResult | null> }> {
  const entries = await mapPool(LIVE_UA_PROBES, PROBE_BATCH_SIZE, async (target) => {
    const response = await safeFetchOptional(url, {
      timeoutMs: PROBE_TIMEOUT_MS,
      maxBytes: PROBE_MAX_BYTES,
      truncate: true,
      accept: BROWSER_ACCEPT,
      headers: { "User-Agent": target.userAgent, "Accept-Language": "en-US,en;q=0.9" },
    });
    return [target.id, observeProbe(target, response, baseline), response] as const;
  });
  return {
    results: Object.fromEntries(entries.map(([id, probe]) => [id, probe])),
    responses: Object.fromEntries(entries.map(([id, , response]) => [id, response])),
  };
}

export async function probeMarkdownNegotiation(url: string): Promise<SafeFetchResult | null> {
  return safeFetchOptional(url, {
    timeoutMs: PROBE_TIMEOUT_MS,
    maxBytes: PROBE_MAX_BYTES,
    truncate: true,
    accept: MARKDOWN_ACCEPT,
    headers: {
      "User-Agent": LIVE_UA_PROBES.find((item) => item.id === "chatgpt-user")!.userAgent,
      Accept: MARKDOWN_ACCEPT,
    },
  });
}

export function observeProbe(
  target: LiveProbeTarget,
  response: { status: number; headers: Record<string, string>; body: string; bytes: number } | null,
  baseline: { status: number; challenge: boolean },
  declaredPolicy: DeclaredPolicy = "Unspecified",
): UaProbeResult {
  const observedHttp = toObservedHttp(response, baseline);
  return {
    id: target.id,
    name: target.name,
    role: target.role,
    userAgent: target.userAgent,
    declaredPolicy,
    observedHttp,
    enforcementGap: declaredPolicy === "Blocked" && observedHttp.status === 200 && !observedHttp.challenge,
  };
}

export function withDeclaredPolicy(probe: UaProbeResult, declaredPolicy: DeclaredPolicy): UaProbeResult {
  return {
    ...probe,
    declaredPolicy,
    enforcementGap: declaredPolicy === "Blocked" && probe.observedHttp.status === 200 && !probe.observedHttp.challenge,
  };
}

export async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await fn(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

function toObservedHttp(
  response: { status: number; headers: Record<string, string>; body: string; bytes: number } | null,
  baseline: { status: number; challenge: boolean },
): ObservedHttp {
  if (!response) {
    return { status: 0, blocked: true, challenge: false, bytes: 0, matchesBaseline: false };
  }
  const challenge = detectChallenge(response.status, response.headers, response.body).length > 0;
  const blocked = challenge || response.status >= 400 || response.status === 0;
  return {
    status: response.status,
    blocked,
    challenge,
    bytes: response.bytes,
    matchesBaseline: response.status === baseline.status && challenge === baseline.challenge,
  };
}
