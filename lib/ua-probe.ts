import { detectChallenge } from "@/lib/html";
import { safeFetchOptional } from "@/lib/safe-fetch";
import type { DeclaredPolicy, ObservedHttp, UaProbeResult } from "@/lib/types";

export type LiveProbeTarget = {
  id: string;
  name: string;
  role: "training" | "search" | "user";
  robotsToken: string;
  userAgent: string;
};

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

export async function probeUserAgents(
  url: string,
  baseline: { status: number; challenge: boolean },
): Promise<Record<string, UaProbeResult>> {
  const entries = await Promise.all(
    LIVE_UA_PROBES.map(async (target) => {
      const response = await safeFetchOptional(url, {
        timeoutMs: 5000,
        maxBytes: 200_000,
        truncate: true,
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        headers: { "User-Agent": target.userAgent },
      });
      return [target.id, observeProbe(target, response, baseline)] as const;
    }),
  );
  return Object.fromEntries(entries);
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
