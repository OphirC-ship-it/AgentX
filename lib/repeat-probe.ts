import { detectChallenge } from "@/lib/html";
import {
  cookieHeaderFromSetCookies,
  extractPageContent,
  isInterstitial,
  jaccardSimilarityPct,
  type ProbeResponse,
} from "@/lib/probe-diff";
import { safeFetchOptional, type SafeFetchResult } from "@/lib/safe-fetch";
import { BROWSER_ACCEPT, BROWSER_HEADERS, LIVE_UA_PROBES } from "@/lib/ua-probe";
import type { RepeatProbeResult, RepeatVisitSnapshot, RepeatabilityVerdict } from "@/lib/types";

const REPEAT_TIMEOUT_MS = 4500;

export function snapshotVisit(response: ProbeResponse | null): RepeatVisitSnapshot {
  if (!response) {
    return {
      status: 0,
      finalUrl: "",
      bytes: 0,
      latencyMs: 0,
      setCookie: false,
      challenge: false,
      textSample: "",
    };
  }
  const extracted = extractPageContent(response.body, response.headers["content-type"] || "");
  return {
    status: response.status,
    finalUrl: response.finalUrl,
    bytes: response.bytes,
    latencyMs: response.latencyMs,
    setCookie: Boolean(response.setCookies?.length),
    challenge: isInterstitial(response) || detectChallenge(response.status, response.headers, response.body).length > 0,
    textSample: extracted.text.slice(0, 400),
  };
}

export function classifyRepeatability(visit1: RepeatVisitSnapshot, visit2: RepeatVisitSnapshot, similarityPct: number): RepeatabilityVerdict {
  const visit1Ok = visitSucceeded(visit1);
  const visit2Ok = visitSucceeded(visit2);
  if (!visit1Ok && visit2Ok && visit1.setCookie) return "cookie_gated";
  if (visit1Ok && (!visit2Ok || visit2.status === 429 || visit2.status === 403 || visit2.challenge)) {
    return "rate_limited_second_hit";
  }
  if (visit1.status === visit2.status && similarityPct >= 90 && visit1Ok === visit2Ok) return "consistent";
  return "inconsistent_drift";
}

export function buildRepeatResult(identity: string, visit1Response: ProbeResponse | null, visit2Response: ProbeResponse | null): RepeatProbeResult {
  const visit1 = snapshotVisit(visit1Response);
  const visit2 = snapshotVisit(visit2Response);
  const visit1Text = visit1Response
    ? extractPageContent(visit1Response.body, visit1Response.headers["content-type"] || "").text
    : "";
  const visit2Text = visit2Response
    ? extractPageContent(visit2Response.body, visit2Response.headers["content-type"] || "").text
    : "";
  const visit1VsVisit2SimilarityPct = jaccardSimilarityPct(visit1Text, visit2Text);
  const verdict = classifyRepeatability(visit1, visit2, visit1VsVisit2SimilarityPct);
  return {
    identity,
    visit1,
    visit2,
    visit1VsVisit2SimilarityPct,
    latencyDeltaMs: visit2.latencyMs - visit1.latencyMs,
    verdict,
    summary: summarizeRepeat(identity, verdict, visit1, visit2, visit1VsVisit2SimilarityPct),
  };
}

export async function runRepeatProbes(input: {
  url: string;
  browserVisit1: SafeFetchResult;
  agentVisit1: SafeFetchResult | null;
}): Promise<RepeatProbeResult[]> {
  const chatgpt = LIVE_UA_PROBES.find((item) => item.id === "chatgpt-user")!;
  const browserCookie = cookieHeaderFromSetCookies(input.browserVisit1.setCookies);
  const agentCookie = cookieHeaderFromSetCookies(input.agentVisit1?.setCookies);

  const [browserVisit2, agentVisit2] = await Promise.all([
    safeFetchOptional(input.url, {
      timeoutMs: REPEAT_TIMEOUT_MS,
      maxBytes: 2_000_000,
      truncate: true,
      accept: BROWSER_ACCEPT,
      headers: {
        ...BROWSER_HEADERS,
        ...(browserCookie ? { Cookie: browserCookie } : {}),
      },
    }),
    safeFetchOptional(input.url, {
      timeoutMs: REPEAT_TIMEOUT_MS,
      maxBytes: 2_000_000,
      truncate: true,
      accept: BROWSER_ACCEPT,
      headers: {
        "User-Agent": chatgpt.userAgent,
        "Accept-Language": "en-US,en;q=0.9",
        ...(agentCookie ? { Cookie: agentCookie } : {}),
      },
    }),
  ]);

  return [
    buildRepeatResult("Human Browser", input.browserVisit1, browserVisit2),
    buildRepeatResult("ChatGPT-User", input.agentVisit1, agentVisit2),
  ];
}

function visitSucceeded(visit: RepeatVisitSnapshot): boolean {
  return visit.status >= 200 && visit.status < 400 && !visit.challenge;
}

function summarizeRepeat(
  identity: string,
  verdict: RepeatabilityVerdict,
  visit1: RepeatVisitSnapshot,
  visit2: RepeatVisitSnapshot,
  similarityPct: number,
): string {
  if (verdict === "consistent") {
    return `${identity} stayed consistent across both visits (${similarityPct}% content parity).`;
  }
  if (verdict === "cookie_gated") {
    return `${identity} was challenged on the first visit and succeeded after a cookie was set.`;
  }
  if (verdict === "rate_limited_second_hit") {
    return `${identity} succeeded on the first visit, then received HTTP ${visit2.status} on the second visit.`;
  }
  return `${identity} drifted between visits (HTTP ${visit1.status} → ${visit2.status}, ${similarityPct}% parity).`;
}
