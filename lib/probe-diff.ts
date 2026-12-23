import * as cheerio from "cheerio";
import { detectChallenge } from "@/lib/html";
import type {
  DeclaredPolicy,
  DifferentialProbe,
  ParityVerdict,
  ProbeEdgeSignals,
  ProbeFingerprint,
} from "@/lib/types";

export type ProbeResponse = {
  status: number;
  finalUrl: string;
  redirected: boolean;
  headers: Record<string, string>;
  body: string;
  bytes: number;
  latencyMs: number;
  setCookies?: string[];
};

export const PARITY_IDENTICAL_MIN = 85;
export const PARITY_DEGRADED_BELOW = 50;
export const PARITY_TEXT_RATIO_MIN = 0.5;
export const PARITY_TEXT_SAMPLE = 2500;

export const WAF_MARKERS: Array<{ vendor: string; pattern: RegExp }> = [
  { vendor: "Cloudflare", pattern: /just a moment|cf-browser-verification|challenge-platform|cf-turnstile|cf-mitigated/i },
  { vendor: "Imperva", pattern: /incapsula|imperva|_incap_|request unsuccessful/i },
  { vendor: "Akamai", pattern: /akamai.?bot|akamai.?ghost|access denied.*akamai/i },
  { vendor: "PerimeterX", pattern: /perimeterx|_pxcaptcha|px-captcha/i },
  { vendor: "CAPTCHA", pattern: /captcha|verify you are human|bot detection/i },
];

const HARD_BLOCK_STATUSES = new Set([0, 401, 403, 429, 451]);

export function fingerprintResponse(response: ProbeResponse | null): ProbeFingerprint {
  if (!response) {
    return emptyFingerprint();
  }
  const extracted = extractPageContent(response.body, response.headers["content-type"] || "");
  return {
    status: response.status,
    finalUrl: response.finalUrl,
    redirected: response.redirected,
    contentType: response.headers["content-type"] || null,
    textLength: extracted.text.length,
    title: extracted.title,
    headings: extracted.headings,
    bytes: response.bytes,
    latencyMs: response.latencyMs,
    setCookie: Boolean(response.setCookies?.length),
    textSample: extracted.text.slice(0, PARITY_TEXT_SAMPLE),
  };
}

export function compactFingerprint(fingerprint: ProbeFingerprint): ProbeFingerprint {
  return { ...fingerprint, textSample: fingerprint.textSample.slice(0, 400) };
}

export function edgeSignals(response: ProbeResponse | null): ProbeEdgeSignals {
  if (!response) {
    return {
      cfRay: null,
      cfMitigated: null,
      server: null,
      challenge: false,
      challengeReasons: ["No response"],
      wafVendor: null,
    };
  }
  const reasons = detectChallenge(response.status, response.headers, response.body);
  const haystack = `${response.headers.server || ""} ${response.headers["cf-mitigated"] || ""} ${response.body.slice(0, 4000)}`;
  const wafVendor =
    WAF_MARKERS.find((item) => item.pattern.test(haystack))?.vendor ||
    (response.headers["cf-ray"] ? "Cloudflare" : null);
  const interstitial = isInterstitial(response);
  if (interstitial && wafVendor && !reasons.some((reason) => reason.toLowerCase().includes(wafVendor.toLowerCase()))) {
    reasons.push(`${wafVendor} challenge marker`);
  }
  return {
    cfRay: response.headers["cf-ray"] || null,
    cfMitigated: response.headers["cf-mitigated"] || null,
    server: response.headers.server || null,
    challenge: reasons.length > 0 || interstitial,
    challengeReasons: reasons,
    wafVendor,
  };
}

export function isInterstitial(response: ProbeResponse | null): boolean {
  if (!response) return false;
  if ((response.headers["cf-mitigated"] || "").toLowerCase() === "challenge") return true;
  const reasons = detectChallenge(response.status, response.headers, response.body);
  if (reasons.some((reason) => !reason.startsWith("HTTP "))) return true;
  const haystack = `${response.headers.server || ""} ${response.body.slice(0, 4000)}`;
  return WAF_MARKERS.some((item) => item.pattern.test(haystack)) && response.body.length < 20_000;
}

export function jaccardSimilarityPct(left: string, right: string): number {
  const a = tokenSet(left);
  const b = tokenSet(right);
  if (!a.size && !b.size) return 100;
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const token of a) if (b.has(token)) overlap += 1;
  return Math.round((overlap / (a.size + b.size - overlap)) * 100);
}

export function headingOverlapPct(left: string[], right: string[]): number {
  if (!left.length && !right.length) return 100;
  if (!left.length || !right.length) return 0;
  const rightSet = new Set(right.map((item) => item.toLowerCase()));
  const hits = left.filter((item) => rightSet.has(item.toLowerCase())).length;
  return Math.round((hits / Math.max(left.length, right.length)) * 100);
}

export function classifyParity(input: {
  baseline: ProbeFingerprint;
  probe: ProbeFingerprint;
  edge: ProbeEdgeSignals;
  interstitial?: boolean;
  markdownNative?: boolean;
}): {
  verdict: ParityVerdict;
  similarityPct: number;
  textRatio: number | null;
  titleMatch: boolean;
  headingOverlapPct: number;
} {
  const similarityPct = jaccardSimilarityPct(input.baseline.textSample, input.probe.textSample);
  const textRatio =
    input.baseline.textLength > 0 ? Number((input.probe.textLength / input.baseline.textLength).toFixed(3)) : null;
  const titleMatch = Boolean(input.baseline.title && input.probe.title && input.baseline.title === input.probe.title);
  const overlap = headingOverlapPct(input.baseline.headings, input.probe.headings);
  const browserHasContent =
    input.baseline.status >= 200 && input.baseline.status < 400 && input.baseline.textLength >= 80;
  const interstitial = Boolean(input.interstitial);
  const classified = { similarityPct, textRatio, titleMatch, headingOverlapPct: overlap };

  if (input.markdownNative && !interstitial) {
    return { ...classified, verdict: "markdown_native" };
  }

  const softStatus = [200, 202, 403, 429].includes(input.probe.status);
  if (browserHasContent && interstitial && softStatus) {
    return { ...classified, verdict: "soft_blocked" };
  }
  if (browserHasContent && interstitial && input.probe.status < 400) {
    return { ...classified, verdict: "soft_blocked" };
  }

  if (HARD_BLOCK_STATUSES.has(input.probe.status) || input.probe.status >= 500) {
    return { ...classified, verdict: "hard_blocked" };
  }

  const samePage =
    !input.baseline.finalUrl ||
    !input.probe.finalUrl ||
    stripUrl(input.baseline.finalUrl) === stripUrl(input.probe.finalUrl);
  if (input.probe.status >= 200 && input.probe.status < 400 && similarityPct >= PARITY_IDENTICAL_MIN && !interstitial && samePage) {
    return { ...classified, verdict: "identical" };
  }
  if (
    input.probe.status >= 200 &&
    input.probe.status < 400 &&
    ((textRatio != null && textRatio < PARITY_TEXT_RATIO_MIN) || similarityPct < PARITY_DEGRADED_BELOW || (!samePage && similarityPct < PARITY_IDENTICAL_MIN))
  ) {
    return { ...classified, verdict: "degraded_partial" };
  }
  if (input.probe.status >= 200 && input.probe.status < 400) {
    return { ...classified, verdict: similarityPct >= PARITY_IDENTICAL_MIN ? "identical" : "degraded_partial" };
  }
  return { ...classified, verdict: "hard_blocked" };
}

export function buildDifferentialProbe(input: {
  id: string;
  name: string;
  role: DifferentialProbe["role"];
  userAgent: string;
  declaredPolicy: DeclaredPolicy;
  robotsTxt: string | null;
  contentSignal: string | null;
  xRobotsTag: string | null;
  baseline: ProbeFingerprint;
  response: ProbeResponse | null;
  markdownNative?: boolean;
}): DifferentialProbe {
  const fingerprint = fingerprintResponse(input.response);
  const edge = edgeSignals(input.response);
  const classified = classifyParity({
    baseline: input.baseline,
    probe: fingerprint,
    edge,
    interstitial: isInterstitial(input.response),
    markdownNative: input.markdownNative ?? isMarkdownNative(input.response),
  });
  return {
    id: input.id,
    name: input.name,
    role: input.role,
    userAgent: input.userAgent,
    declaredPolicy: input.declaredPolicy,
    robotsTxt: input.robotsTxt,
    contentSignal: input.contentSignal,
    xRobotsTag: input.xRobotsTag,
    edge,
    fingerprint: compactFingerprint(fingerprint),
    textRatio: classified.textRatio,
    titleMatch: classified.titleMatch,
    headingOverlapPct: classified.headingOverlapPct,
    similarityPct: classified.similarityPct,
    verdict: classified.verdict,
    summary: summarizeParity(input.name, input.declaredPolicy, classified.verdict, classified.similarityPct, edge),
  };
}

export function isMarkdownNative(response: ProbeResponse | null): boolean {
  if (!response) return false;
  const type = (response.headers["content-type"] || "").toLowerCase();
  if (type.includes("text/markdown") || type.includes("text/x-markdown")) return true;
  if (response.headers["x-markdown-tokens"]) return true;
  try {
    return new URL(response.finalUrl).pathname.toLowerCase().endsWith(".md");
  } catch {
    return false;
  }
}

export function summarizeParity(
  name: string,
  declaredPolicy: DeclaredPolicy,
  verdict: ParityVerdict,
  similarityPct: number,
  edge: ProbeEdgeSignals,
): string {
  if (verdict === "markdown_native") {
    return `${name} was served a clean Markdown version for agents.`;
  }
  if (verdict === "identical") {
    return `Served identical content (${similarityPct}% parity with human browser).`;
  }
  if (verdict === "soft_blocked") {
    const policy = declaredPolicy === "Allowed" ? "Allowed in robots.txt, but " : "";
    const vendor = edge.wafVendor || "the edge";
    const wall = edge.cfMitigated === "challenge" || /challenge/i.test(edge.challengeReasons.join(" "))
      ? "JS challenge"
      : "challenge wall";
    return `${policy}${vendor} returned a ${edge.challenge ? wall : "wall"} (soft block — ${similarityPct}% content parity vs. regular browser).`;
  }
  if (verdict === "degraded_partial") {
    return `${name} received a thinner or different page (${similarityPct}% parity with human browser).`;
  }
  return `${name} was blocked before it could read the page.`;
}

export function extractPageContent(
  body: string,
  contentType: string,
): { text: string; title: string | null; headings: string[] } {
  if (!body) return { text: "", title: null, headings: [] };
  if (/markdown|text\/plain/i.test(contentType) && !/<html|<body/i.test(body.slice(0, 200))) {
    const lines = body
      .split(/\n+/)
      .map((line) => line.replace(/^#+\s*/, "").trim())
      .filter(Boolean);
    return {
      text: body.replace(/\s+/g, " ").trim(),
      title: lines[0] || null,
      headings: lines.filter((line) => line.length < 120).slice(0, 6),
    };
  }
  const $ = cheerio.load(body);
  $("script, style, noscript, svg, template").remove();
  const headings = $("h1, h2")
    .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
    .get()
    .filter(Boolean)
    .slice(0, 8);
  return {
    text: $("body").text().replace(/\s+/g, " ").trim() || $.root().text().replace(/\s+/g, " ").trim(),
    title: $("title").first().text().trim() || null,
    headings,
  };
}

export function cookieHeaderFromSetCookies(setCookies: string[] | undefined): string | undefined {
  const pairs = (setCookies ?? [])
    .map((cookie) => cookie.split(";")[0]?.trim())
    .filter((pair): pair is string => Boolean(pair && pair.includes("=")));
  return pairs.length ? pairs.join("; ") : undefined;
}

function emptyFingerprint(): ProbeFingerprint {
  return {
    status: 0,
    finalUrl: "",
    redirected: false,
    contentType: null,
    textLength: 0,
    title: null,
    headings: [],
    bytes: 0,
    latencyMs: 0,
    setCookie: false,
    textSample: "",
  };
}

function tokenSet(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .split(/[^a-z0-9\u0590-\u05ff]+/i)
      .map((token) => token.trim())
      .filter((token) => token.length > 2),
  );
}

function stripUrl(value: string): string {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return value;
  }
}
