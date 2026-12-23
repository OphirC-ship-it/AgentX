import { detectChallenge } from "@/lib/html";
import { safeFetch, safeFetchOptional, type SafeFetchResult } from "@/lib/safe-fetch";
import {
  BROWSER_ACCEPT,
  BROWSER_HEADERS,
  LIVE_UA_PROBES,
  MARKDOWN_ACCEPT,
  type LiveProbeTarget,
} from "@/lib/ua-identities";
import type { DeclaredPolicy, ObservedHttp, UaProbeResult } from "@/lib/types";

export {
  ACCESS_AGENT_TOKENS,
  BROWSER_ACCEPT,
  BROWSER_HEADERS,
  BROWSER_USER_AGENT,
  LIVE_UA_PROBES,
  MARKDOWN_ACCEPT,
  TRAINING_AGENT_TOKENS,
  type LiveProbeTarget,
} from "@/lib/ua-identities";

const PROBE_TIMEOUT_MS = 4500;
const PROBE_MAX_BYTES = 2_000_000;
const PROBE_BATCH_SIZE = 6;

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
