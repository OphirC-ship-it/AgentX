import { AGENTS } from "@/lib/agents";
import { classifySearchForAgents, detectSearchAdvertisement, observeCloudflare } from "@/lib/cloudflare";
import { allPolicyUserAgents } from "@/lib/cloudflare-policies";
import { analyzeHtml, analyzeLlmsTxt, detectChallenge, looksLikeJson, looksLikeOpenApi } from "@/lib/html";
import { evaluateRobots, parseRobots } from "@/lib/robots";
import { headerValue, safeFetch, safeFetchOptional, type SafeFetchResult } from "@/lib/safe-fetch";
import { scoreSignals } from "@/lib/scoring";
import { declaredPolicyFor } from "@/lib/declared-policy";
import { attachParityToProbes, buildReliabilityReport } from "@/lib/reliability";
import { buildAuditDepth } from "@/lib/audit-depth";
import { buildVisitorReport } from "@/lib/visitors";
import {
  LIVE_UA_PROBES,
  fetchBrowserBaseline,
  probeMarkdownNegotiation,
  runLiveUaProbes,
  withDeclaredPolicy,
} from "@/lib/ua-probe";
import { formatScanError } from "@/lib/scan-error";
import { SsrfError, normalizeTargetUrl } from "@/lib/ssrf";
import { apexWwwHostname, buildScanDiagnostics } from "@/lib/deep-diagnostics";
import { auditTlsPool } from "@/lib/tls-diagnostics";
import { emulateBrowsingJourney } from "@/lib/agent-browser";
import { findLeadUrl, runBrowserVisits, MOBILE_SAFARI_UA } from "@/lib/browser-visit";
import { buildMuseReadyReport, detectMuseVendor, type MusePageResult, type MuseProfileResult } from "@/lib/muse-ready";
import { BROWSER_ACCEPT, BROWSER_HEADERS } from "@/lib/ua-identities";
import dns from "node:dns/promises";
import type {
  DiscoverySignals,
  HtmlSignals,
  HttpSignals,
  LlmsSignals,
  RobotsSignals,
  ScanDiagnostics,
  ScanRecord,
  ScanSignals,
  SearchForAgentsSignals,
  TlsPoolReport,
  WellKnownHit,
} from "@/lib/types";

const SECURITY_HEADERS = [
  "strict-transport-security",
  "content-security-policy",
  "x-frame-options",
  "x-content-type-options",
  "referrer-policy",
  "permissions-policy",
];

export async function analyzeUrl(input: string, requesterIp: string | null = null): Promise<ScanRecord> {
  const started = Date.now();
  const id = crypto.randomUUID();
  let url: URL;
  try {
    url = normalizeTargetUrl(input);
  } catch (error) {
    return errorScan(id, input, started, requesterIp, error);
  }

  const tlsAudit = startTlsAudits(url);

  try {
    const origin = url.origin;
    const homepage = await fetchBrowserBaseline(url.toString());
    const leadUrl = homepage.body ? findLeadUrl(homepage.body, homepage.finalUrl || url.toString()) : null;
    const browserVisitsPromise = runBrowserVisits({ url: homepage.finalUrl || url.toString(), leadUrl });
    const mobilePromise = fetchProfile(homepage.finalUrl || url.toString(), MOBILE_SAFARI_UA);
    const mobileLeadPromise = leadUrl ? fetchProfile(leadUrl, MOBILE_SAFARI_UA) : Promise.resolve(null);
    const desktopLeadPromise = leadUrl ? fetchProfile(leadUrl, null) : Promise.resolve(null);
    const cnamePromise = lookupCname(url.hostname);

    const baselineChallenge = detectChallenge(homepage.status, homepage.headers, homepage.body);
    const probePromise = runLiveUaProbes(url.toString(), {
      status: homepage.status,
      challenge: baselineChallenge.length > 0,
    });
    const markdownPromise = probeMarkdownNegotiation(url.toString());
    const journeyPromise = emulateBrowsingJourney({
      startUrl: homepage.finalUrl || url.toString(),
      homepage,
    }).catch(() => null);

    const [
      robotsRes,
      llmsRes,
      llmsFullRes,
      sitemapRes,
      mcpRes,
      pluginRes,
      agentRes,
      openApiRes,
      swaggerRes,
      searchRes,
      liveProbes,
      markdownResponse,
      journey,
    ] = await Promise.all([
      safeFetchOptional(`${origin}/robots.txt`, { timeoutMs: 5000, maxBytes: 512_000, accept: "text/plain,*/*" }),
      safeFetchOptional(`${origin}/llms.txt`, { timeoutMs: 5000, maxBytes: 200_000, accept: "text/plain,text/markdown,*/*" }),
      safeFetchOptional(`${origin}/llms-full.txt`, { timeoutMs: 5000, maxBytes: 400_000, accept: "text/plain,text/markdown,*/*" }),
      safeFetchOptional(`${origin}/sitemap.xml`, { timeoutMs: 5000, maxBytes: 512_000, accept: "application/xml,text/xml,*/*" }),
      safeFetchOptional(`${origin}/.well-known/mcp`, { timeoutMs: 4000, maxBytes: 100_000 }),
      safeFetchOptional(`${origin}/.well-known/ai-plugin.json`, { timeoutMs: 4000, maxBytes: 100_000 }),
      safeFetchOptional(`${origin}/.well-known/agent.json`, { timeoutMs: 4000, maxBytes: 100_000 }),
      safeFetchOptional(`${origin}/openapi.json`, { timeoutMs: 4000, maxBytes: 200_000 }),
      safeFetchOptional(`${origin}/swagger.json`, { timeoutMs: 4000, maxBytes: 200_000 }),
      safeFetchOptional(`${origin}/.well-known/search?q=${encodeURIComponent("site overview")}`, {
        timeoutMs: 5000,
        maxBytes: 80_000,
        accept: "text/markdown,text/plain,*/*",
      }),
      probePromise,
      markdownPromise,
      journeyPromise,
    ]);
    const rawProbes = liveProbes.results;

    const challengeReasons = baselineChallenge;
    const http = toHttpSignals(homepage, challengeReasons);
    const html = homepage.body && looksLikeHtml(homepage) ? analyzeHtml(homepage.body) : null;
    const robots = toRobotsSignals(robotsRes);
    const llms = toLlmsSignals(llmsRes, llmsFullRes);
    const advertisedSearch = detectSearchAdvertisement(homepage.body);
    const searchForAgents = classifySearchForAgents({
      status: searchRes?.status ?? null,
      contentType: searchRes?.headers["content-type"] ?? null,
      body: searchRes?.body ?? "",
      advertised: advertisedSearch,
    });
    const discovery = toDiscoverySignals({
      mcpRes,
      pluginRes,
      agentRes,
      openApiRes,
      swaggerRes,
      sitemapRes,
      robots,
      html,
      searchForAgents,
    });
    const robotsText =
      robotsRes && robotsRes.status >= 200 && robotsRes.status < 300 ? robotsRes.body : null;
    const cloudflare = observeCloudflare({
      headers: homepage.headers,
      server: http.server,
      body: homepage.body,
      challengeReasons,
      contentSignalHeader: http.contentSignal,
      robotsText,
      robotsDecisions: robots.agents,
      search: searchForAgents,
    });

    const signals: ScanSignals = {
      url: url.toString(),
      http,
      html,
      robots,
      llms,
      discovery,
      cloudflare,
      probes: rawProbes,
      errors: [],
    };
    for (const target of LIVE_UA_PROBES) {
      const probe = signals.probes?.[target.id];
      if (probe) signals.probes![target.id] = withDeclaredPolicy(probe, declaredPolicyFor(target.robotsToken, signals));
    }
    const reliability = await buildReliabilityReport({
      origin,
      url: url.toString(),
      homepage,
      signals,
      probes: signals.probes ?? {},
      responses: liveProbes.responses,
      markdownResponse,
      existing: {
        mcp: mcpRes,
        plugin: pluginRes,
        agentJson: agentRes,
        llmsTxt: llmsRes,
        llmsFullTxt: llmsFullRes,
      },
    });
    signals.probes = attachParityToProbes(signals.probes ?? {}, reliability);
    signals.reliability = reliability;
    const [browserVisits, mobileHome, mobileLead, desktopLead, cname] = await Promise.all([
      browserVisitsPromise,
      mobilePromise,
      mobileLeadPromise,
      desktopLeadPromise,
      cnamePromise,
    ]);
    const detection = detectMuseVendor({
      headers: homepage.headers,
      cookies: homepage.setCookies ?? [],
      body: homepage.body,
      cname,
      server: homepage.headers.server ?? null,
    });
    const desktopHome = pageFromFetch(homepage.finalUrl || url.toString(), homepage.status, homepage.headers, homepage.body);
    const profiles: MuseProfileResult[] = [
      { id: "desktop-chrome", label: "Desktop Chrome", homepage: desktopHome, lead: desktopLead },
      { id: "mobile-safari", label: "Mobile Safari", homepage: mobileHome, lead: mobileLead },
      browserVisits.headless,
    ];
    const museReady = buildMuseReadyReport({ detection, profiles, leadUrl, lang: "en" });
    const scored = scoreSignals(signals, {
      journey,
      muse: museReady,
      markdownServed: Boolean(reliability.discovery.markdownNegotiation.servedMarkdown),
    });
    const diagnostics = await finishDiagnostics(url.toString(), tlsAudit, signals);
    const highlights = [...scored.highlights];
    if (diagnostics.tlsPool?.diagnosis) {
      highlights.unshift(diagnostics.tlsPool.diagnosis.impactSummary);
    }
    const latencyMs = Date.now() - started;
    const visitors = buildVisitorReport({
      httpStatus: http.status,
      challenge: http.challenge,
      probes: signals.probes,
      robots: robots.agents,
      robotsText: robots.rawPreview,
      cloudflare: scored.cloudflare,
      agents: scored.agents,
      reliability,
      instinct: browserVisits.instinct,
      includeTech: true,
      lang: "en",
    });
    const recordBase = {
      id,
      url: url.toString(),
      createdAt: new Date().toISOString(),
      latencyMs,
      status: "ok" as const,
      error: null,
      diagnostics,
      overallScore: scored.overallScore,
      getInScore: scored.getInScore,
      actionScore: scored.actionScore,
      readiness: scored.readiness,
      museReady,
      instinctProbe: browserVisits.instinct,
      subScores: scored.subScores,
      highlights,
      agents: scored.agents,
      cloudflare: scored.cloudflare,
      actionability: html?.actionability ?? null,
      journey,
      signals,
      reliability,
      visitors,
      requesterIp,
    };

    return {
      ...recordBase,
      auditDepth: buildAuditDepth(recordBase),
    };
  } catch (error) {
    const diagnostics = await finishDiagnostics(url.toString(), tlsAudit, null);
    return errorScan(id, url.toString(), started, requesterIp, error, diagnostics);
  }
}

function startTlsAudits(url: URL): Promise<{ tlsPool: TlsPoolReport | null; wwwTlsPool: TlsPoolReport | null }> {
  if (url.protocol !== "https:") {
    return Promise.resolve({ tlsPool: null, wwwTlsPool: null });
  }
  const port = url.port ? Number(url.port) : 443;
  const wwwHost = apexWwwHostname(url.hostname);
  return Promise.all([
    auditTlsPool(url.hostname, { port }),
    wwwHost ? auditTlsPool(wwwHost, { port }) : Promise.resolve(null),
  ]).then(([tlsPool, wwwTlsPool]) => ({ tlsPool, wwwTlsPool }));
}

async function finishDiagnostics(
  url: string,
  tlsAudit: Promise<{ tlsPool: TlsPoolReport | null; wwwTlsPool: TlsPoolReport | null }>,
  signals: ScanSignals | null,
): Promise<ScanDiagnostics> {
  const pools = await tlsAudit.catch(() => ({ tlsPool: null, wwwTlsPool: null }));
  return buildScanDiagnostics({
    url,
    tlsPool: pools.tlsPool,
    wwwTlsPool: pools.wwwTlsPool,
    signals,
  });
}

function errorScan(
  id: string,
  url: string,
  started: number,
  requesterIp: string | null,
  error: unknown,
  diagnostics: ScanDiagnostics | null = null,
): ScanRecord {
  const ssrf = error instanceof SsrfError;
  const details = ssrf ? null : formatScanError(error, url);
  const message = ssrf
    ? error instanceof Error
      ? error.message
      : "Scan failed."
    : details?.explanation || "Scan failed.";
  return {
    id,
    url,
    createdAt: new Date().toISOString(),
    latencyMs: Date.now() - started,
    status: "error",
    error: message,
    errorDetails: details,
    diagnostics,
    overallScore: 0,
    subScores: { access: 0, readability: 0, metadata: 0, discovery: 0, policy: 0 },
    highlights: [ssrf ? "The URL was rejected by the SSRF guard." : details?.headline || message],
    agents: [],
    cloudflare: undefined,
    actionability: null,
    journey: null,
    signals: null,
    requesterIp,
  };
}

function looksLikeHtml(result: { headers: Record<string, string>; body: string }): boolean {
  const type = result.headers["content-type"] || "";
  return type.includes("html") || /<html|<body|<div/i.test(result.body.slice(0, 500));
}

function toHttpSignals(
  homepage: SafeFetchResult,
  challengeReasons: string[],
): HttpSignals {
  const securityHeaders = SECURITY_HEADERS.filter((name) => Boolean(homepage.headers[name]));
  return {
    finalUrl: homepage.finalUrl,
    status: homepage.status,
    redirected: homepage.redirected,
    headers: pickHeaders(homepage.headers),
    xRobotsTag: headerValue(homepage.headers, "x-robots-tag"),
    contentSignal: headerValue(homepage.headers, "content-signal"),
    cacheControl: headerValue(homepage.headers, "cache-control"),
    securityHeaders,
    challenge: challengeReasons.length > 0,
    challengeReasons,
    server: headerValue(homepage.headers, "server"),
    contentType: headerValue(homepage.headers, "content-type"),
    bytes: homepage.bytes,
    latencyMs: homepage.latencyMs,
  };
}

function pickHeaders(headers: Record<string, string>): Record<string, string> {
  const keep = [
    "content-type",
    "cache-control",
    "x-robots-tag",
    "content-signal",
    "server",
    "cf-ray",
    "cf-mitigated",
    "link",
    "x-markdown-tokens",
    "x-frame-options",
    "strict-transport-security",
    "content-security-policy",
    "retry-after",
  ];
  const out: Record<string, string> = {};
  for (const key of keep) {
    if (headers[key]) out[key] = headers[key];
  }
  return out;
}

function toRobotsSignals(
  robotsRes: Awaited<ReturnType<typeof safeFetchOptional>>,
): RobotsSignals {
  const present = Boolean(robotsRes && robotsRes.status >= 200 && robotsRes.status < 300 && robotsRes.body.trim());
  const parsed = present && robotsRes ? parseRobots(robotsRes.body) : { groups: [], sitemaps: [] };
  const agents: RobotsSignals["agents"] = {};
  const userAgents = new Set<string>([
    ...AGENTS.flatMap((agent) => agent.userAgents),
    ...allPolicyUserAgents(),
    "Claude-Agent",
    "Googlebot",
    "Google-Agent",
    "meta-externalagent",
    "meta-externalfetcher",
    "Meta-ExternalAgent",
    "Meta-ExternalFetcher",
    "__usage_ai-training",
  ]);
  for (const userAgent of userAgents) {
    agents[userAgent] = evaluateRobots(parsed, userAgent, "/");
  }
  for (const agent of AGENTS) {
    if (!agent.userAgents.length) continue;
    const decisions = agent.userAgents.map((ua) => agents[ua] ?? evaluateRobots(parsed, ua, "/"));
    const blocked = decisions.find((item) => !item.allowed);
    agents[agent.userAgents[0]] = blocked ?? decisions[0];
  }
  return {
    present,
    status: robotsRes?.status ?? null,
    sitemaps: parsed.sitemaps,
    rawPreview: present && robotsRes ? robotsRes.body.slice(0, 4000) : null,
    agents,
  };
}

function toLlmsSignals(
  llmsRes: Awaited<ReturnType<typeof safeFetchOptional>>,
  llmsFullRes: Awaited<ReturnType<typeof safeFetchOptional>>,
): LlmsSignals {
  const llmsPresent = Boolean(llmsRes && llmsRes.status >= 200 && llmsRes.status < 300 && llmsRes.body.trim());
  const structure = llmsPresent && llmsRes ? analyzeLlmsTxt(llmsRes.body) : { structured: false, hasTitle: false, linkCount: 0, actionHints: false };
  return {
    llmsTxt: {
      present: llmsPresent,
      status: llmsRes?.status ?? null,
      structured: structure.structured,
      hasTitle: structure.hasTitle,
      linkCount: structure.linkCount,
      bytes: llmsRes?.bytes ?? 0,
      actionHints: structure.actionHints,
    },
    llmsFullTxt: {
      present: Boolean(llmsFullRes && llmsFullRes.status >= 200 && llmsFullRes.status < 300 && llmsFullRes.body.trim()),
      status: llmsFullRes?.status ?? null,
      bytes: llmsFullRes?.bytes ?? 0,
    },
  };
}

function toDiscoverySignals(input: {
  mcpRes: Awaited<ReturnType<typeof safeFetchOptional>>;
  pluginRes: Awaited<ReturnType<typeof safeFetchOptional>>;
  agentRes: Awaited<ReturnType<typeof safeFetchOptional>>;
  openApiRes: Awaited<ReturnType<typeof safeFetchOptional>>;
  swaggerRes: Awaited<ReturnType<typeof safeFetchOptional>>;
  sitemapRes: Awaited<ReturnType<typeof safeFetchOptional>>;
  robots: RobotsSignals;
  html: HtmlSignals | null;
  searchForAgents: SearchForAgentsSignals;
}): DiscoverySignals {
  const sitemapFromRobots = input.robots.sitemaps[0] ?? null;
  const sitemapPresent = Boolean(
    (input.sitemapRes && input.sitemapRes.status >= 200 && input.sitemapRes.status < 300 && /<urlset|<sitemapindex/i.test(input.sitemapRes.body)) ||
      sitemapFromRobots,
  );
  return {
    mcp: wellKnown(input.mcpRes),
    aiPlugin: wellKnown(input.pluginRes, true),
    agentJson: wellKnown(input.agentRes, true),
    openApi: openApiHit(input.openApiRes),
    swagger: openApiHit(input.swaggerRes),
    searchForAgents: input.searchForAgents,
    sitemap: {
      present: sitemapPresent,
      status: input.sitemapRes?.status ?? null,
      url: sitemapFromRobots || (input.sitemapRes ? input.sitemapRes.finalUrl : null),
      source: sitemapFromRobots ? "robots" : input.sitemapRes && sitemapPresent ? "default" : null,
    },
  };
}

function wellKnown(
  result: Awaited<ReturnType<typeof safeFetchOptional>>,
  requireJson = false,
): WellKnownHit {
  const present = Boolean(
    result &&
      result.status >= 200 &&
      result.status < 300 &&
      result.body.trim() &&
      (!requireJson || looksLikeJson(result.body)),
  );
  return {
    present,
    status: result?.status ?? null,
    contentType: result?.headers["content-type"] ?? null,
    validJson: result ? looksLikeJson(result.body) : false,
    bytes: result?.bytes ?? 0,
  };
}

function openApiHit(result: Awaited<ReturnType<typeof safeFetchOptional>>): WellKnownHit {
  const present = Boolean(result && result.status >= 200 && result.status < 300 && looksLikeOpenApi(result.body));
  return {
    present,
    status: result?.status ?? null,
    contentType: result?.headers["content-type"] ?? null,
    validJson: result ? looksLikeJson(result.body) : false,
    bytes: result?.bytes ?? 0,
  };
}

async function fetchProfile(url: string, userAgent: string | null): Promise<MusePageResult | null> {
  try {
    const response = await safeFetch(url, {
      timeoutMs: 8000,
      maxBytes: 1_500_000,
      accept: BROWSER_ACCEPT,
      headers: userAgent ? { ...BROWSER_HEADERS, "User-Agent": userAgent } : BROWSER_HEADERS,
    });
    return pageFromFetch(response.finalUrl || url, response.status, response.headers, response.body);
  } catch {
    return {
      url,
      status: 0,
      challenge: false,
      blocked: true,
      reasons: ["The profile request did not finish."],
    };
  }
}

function pageFromFetch(url: string, status: number, headers: Record<string, string>, body: string): MusePageResult {
  const reasons = detectChallenge(status, headers, body);
  const challenge = reasons.length > 0;
  return {
    url,
    status,
    challenge,
    blocked: challenge || status >= 400 || status === 0,
    reasons,
  };
}

async function lookupCname(hostname: string): Promise<string | null> {
  try {
    const records = await dns.resolveCname(hostname);
    return records[0] ?? null;
  } catch {
    return null;
  }
}
