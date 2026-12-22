import { describe, expect, it } from "vitest";
import {
  agentRole,
  buildActionPlan,
  buildAgentMatrix,
  buildCopySummary,
  buildExecutiveKpis,
  buildWhatWasTested,
  filterAgentMatrix,
  natureOfBlock,
} from "@/lib/audit-report";
import { scoreSignals } from "@/lib/scoring";
import type { ScanRecord, ScanSignals } from "@/lib/types";

function baseSignals(overrides: Partial<ScanSignals> = {}): ScanSignals {
  return {
    url: "https://example.com/",
    http: {
      finalUrl: "https://example.com/",
      status: 200,
      redirected: false,
      headers: {},
      xRobotsTag: null,
      contentSignal: null,
      cacheControl: "max-age=60",
      securityHeaders: ["strict-transport-security"],
      challenge: false,
      challengeReasons: [],
      server: "nginx",
      contentType: "text/html",
      bytes: 1200,
      latencyMs: 120,
    },
    html: {
      title: "Example",
      metaDescription: "Example site",
      textLength: 1400,
      htmlLength: 4000,
      textDensity: 0.35,
      scriptCount: 1,
      jsShell: false,
      landmarks: ["header", "nav", "main", "footer"],
      jsonLdCount: 1,
      jsonLdTypes: ["WebSite"],
      openGraph: ["og:title"],
      hasCanonical: true,
      lang: "en",
      h1Count: 1,
      linkCount: 12,
      imageCount: 1,
      imagesMissingAlt: 0,
      unlabeledControls: 0,
      openApiHints: [],
      actionability: {
        formCount: 1,
        inputCount: 2,
        submitCount: 1,
        mailto: ["hello@example.com"],
        tel: [],
        summary: "Lead form detected.",
      },
    },
    robots: {
      present: true,
      status: 200,
      sitemaps: ["https://example.com/sitemap.xml"],
      rawPreview: "User-agent: *\nAllow: /",
      agents: {
        GPTBot: { allowed: true, matchedRule: "Allow: /", crawlDelay: null, group: "wildcard", userAgent: "GPTBot" },
        "OAI-SearchBot": { allowed: true, matchedRule: "Allow: /", crawlDelay: null, group: "wildcard", userAgent: "OAI-SearchBot" },
        "ChatGPT-User": { allowed: true, matchedRule: "Allow: /", crawlDelay: null, group: "wildcard", userAgent: "ChatGPT-User" },
      },
    },
    llms: {
      llmsTxt: { present: true, status: 200, structured: true, hasTitle: true, linkCount: 4, bytes: 200 },
      llmsFullTxt: { present: false, status: 404, bytes: 0 },
    },
    discovery: {
      mcp: { present: false, status: 404, contentType: null, validJson: false, bytes: 0 },
      aiPlugin: { present: false, status: 404, contentType: null, validJson: false, bytes: 0 },
      agentJson: { present: false, status: 404, contentType: null, validJson: false, bytes: 0 },
      openApi: { present: false, status: 404, contentType: null, validJson: false, bytes: 0 },
      swagger: { present: false, status: 404, contentType: null, validJson: false, bytes: 0 },
      searchForAgents: {
        present: true,
        ready: true,
        advertised: true,
        status: 200,
        contentType: "application/json",
        note: "Search for Agents endpoint detected.",
      },
      sitemap: { present: true, status: 200, url: "https://example.com/sitemap.xml", source: "default" },
    },
    probes: {
      gptbot: {
        id: "gptbot",
        name: "GPTBot",
        role: "training",
        userAgent: "GPTBot",
        declaredPolicy: "Allowed",
        observedHttp: { status: 200, blocked: false, challenge: false, bytes: 1200, matchesBaseline: true },
        enforcementGap: false,
      },
      "oai-searchbot": {
        id: "oai-searchbot",
        name: "OAI-SearchBot",
        role: "search",
        userAgent: "OAI-SearchBot",
        declaredPolicy: "Allowed",
        observedHttp: { status: 200, blocked: false, challenge: false, bytes: 1200, matchesBaseline: true },
        enforcementGap: false,
      },
    },
    errors: [],
    ...overrides,
  };
}

function scanFrom(signals: ScanSignals, extras: Partial<ScanRecord> = {}): ScanRecord {
  const scored = scoreSignals(signals);
  return {
    id: "scan-audit",
    url: signals.url,
    createdAt: "2026-12-22T12:00:00.000Z",
    latencyMs: signals.http.latencyMs,
    status: "ok",
    error: null,
    overallScore: scored.overallScore,
    subScores: scored.subScores,
    highlights: scored.highlights,
    agents: scored.agents,
    cloudflare: scored.cloudflare,
    actionability: signals.html?.actionability ?? null,
    signals,
    requesterIp: null,
    diagnostics: {
      tlsPool: {
        hostname: "example.com",
        port: 443,
        totalIps: 2,
        healthyIps: 2,
        brokenIps: 0,
        estimatedFailureRatePct: 0,
        results: [],
        diagnosis: null,
      },
      wwwTlsPool: null,
      deepDiagnostics: [],
      healthySummary: "All DNS/TLS endpoints healthy",
    },
    ...extras,
  };
}

describe("executive audit builders", () => {
  it("builds the live What Was Tested checklist with exact evidence", () => {
    const checks = buildWhatWasTested(scanFrom(baseSignals()));
    expect(checks).toHaveLength(8);
    expect(checks.map((item) => item.name)).toEqual([
      "Homepage HTTPS / TLS & Latency",
      "robots.txt Policy Directives",
      "Live Per-Agent User-Agent HTTP Probes",
      "Content-Signal & X-Robots-Tag Headers",
      "Server-Rendered HTML & Semantic Landmarks",
      "Machine-Readable Metadata",
      "Actionability & Lead Capture",
      "Cloudflare Edge, Bot Preference Sync & /.well-known/search",
    ]);
    expect(checks.find((item) => item.id === "html")?.evidence).toContain("1400 characters");
    expect(checks.find((item) => item.id === "html")?.evidence).toContain("header, nav, main, footer");
    expect(checks.find((item) => item.id === "ua-probes")?.evidence).toContain("2 probes run");
    expect(checks.find((item) => item.id === "metadata")?.evidence).toContain("WebSite");
    expect(checks.find((item) => item.id === "actionability")?.evidence).toContain("1 <form>");
    expect(checks.every((item) => item.status === "Pass" || item.status === "Warning" || item.status === "Info")).toBe(true);
  });

  it("classifies training robots blocks as intentional policy, not a technical alarm", () => {
    const signals = baseSignals({
      robots: {
        present: true,
        status: 200,
        sitemaps: ["https://example.com/sitemap.xml"],
        rawPreview: "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /",
        agents: {
          GPTBot: { allowed: false, matchedRule: "Disallow: /", crawlDelay: null, group: "specific", userAgent: "GPTBot" },
          "OAI-SearchBot": { allowed: true, matchedRule: "Allow: /", crawlDelay: null, group: "wildcard", userAgent: "OAI-SearchBot" },
          "ChatGPT-User": { allowed: true, matchedRule: "Allow: /", crawlDelay: null, group: "wildcard", userAgent: "ChatGPT-User" },
        },
      },
      probes: {
        gptbot: {
          id: "gptbot",
          name: "GPTBot",
          role: "training",
          userAgent: "GPTBot",
          declaredPolicy: "Blocked",
          observedHttp: { status: 200, blocked: false, challenge: false, bytes: 1200, matchesBaseline: true },
          enforcementGap: true,
        },
      },
    });
    const scan = scanFrom(signals);
    const gpt = scan.agents.find((agent) => agent.id === "gptbot")!;
    expect(agentRole(gpt)).toBe("Training");
    expect(natureOfBlock(gpt, scan).text).toBe(
      "Intentional Training Policy (Declarative only — server still returned HTTP 200)",
    );
    const kpis = buildExecutiveKpis(scan);
    expect(kpis.policyBlocked).toBeGreaterThanOrEqual(1);
    expect(kpis.technicalBlocked).toBe(0);
    expect(kpis.openAgents).toBeGreaterThan(0);
    const plan = buildActionPlan(scan);
    expect(plan.policy.some((item) => item.happening.includes("No fix required unless you want hard edge enforcement"))).toBe(
      true,
    );
    expect(plan.critical.some((item) => item.id === "robots-access")).toBe(false);
  });

  it("counts Search/User robots blocks and WAF challenges as technical issues", () => {
    const signals = baseSignals({
      http: {
        ...baseSignals().http,
        status: 403,
        challenge: true,
        challengeReasons: ["cf-mitigated"],
      },
    });
    const scan = scanFrom(signals);
    const search = scan.agents.find((agent) => agent.id === "oai-searchbot")!;
    expect(natureOfBlock(search, scan).text).toBe("Edge / WAF Block (HTTP 403 / Challenge)");
    const kpis = buildExecutiveKpis(scan);
    expect(kpis.technicalBlocked).toBeGreaterThan(0);
    const plan = buildActionPlan(scan);
    expect(plan.critical.some((item) => item.id === "waf")).toBe(true);
    expect(plan.critical[0]?.owner).toBe("Infra / DevOps");
    expect(plan.critical[0]?.snippet).toBeTruthy();
  });

  it("recommends metadata, lead capture, llms.txt, and well-known search when missing", () => {
    const signals = baseSignals({
      html: {
        ...baseSignals().html!,
        jsonLdCount: 0,
        jsonLdTypes: [],
        openGraph: [],
        hasCanonical: false,
        landmarks: ["main"],
        actionability: {
          formCount: 0,
          inputCount: 0,
          submitCount: 0,
          mailto: [],
          tel: [],
          summary: "No HTML lead/contact form, email link, or phone link detected.",
        },
      },
      llms: {
        llmsTxt: { present: false, status: 404, structured: false, hasTitle: false, linkCount: 0, bytes: 0 },
        llmsFullTxt: { present: false, status: 404, bytes: 0 },
      },
      discovery: {
        ...baseSignals().discovery,
        sitemap: { present: false, status: 404, url: null, source: null },
        searchForAgents: {
          present: false,
          ready: false,
          advertised: false,
          status: 404,
          contentType: null,
          note: "No Cloudflare Search for Agents endpoint was detected at /.well-known/search.",
        },
      },
    });
    const plan = buildActionPlan(scanFrom(signals));
    const ids = plan.recommended.map((item) => item.id);
    expect(ids).toEqual(expect.arrayContaining(["jsonld", "opengraph", "sitemap", "canonical", "lead-form", "llms", "well-known-search", "landmarks"]));
    expect(plan.recommended.find((item) => item.id === "jsonld")?.snippet).toContain("application/ld+json");
    expect(buildExecutiveKpis(scanFrom(signals)).requiredActions).toBe(plan.critical.length + plan.recommended.length);
  });

  it("filters the agent matrix and writes a copyable executive summary", () => {
    const scan = scanFrom(baseSignals());
    const rows = buildAgentMatrix(scan);
    expect(rows.length).toBe(scan.agents.length);
    expect(filterAgentMatrix(rows, "open").every((row) => row.natureKind === "open" || row.natureKind === "partial")).toBe(true);
    const blockedScan = scanFrom(
      baseSignals({
        robots: {
          present: true,
          status: 200,
          sitemaps: ["https://example.com/sitemap.xml"],
          rawPreview: "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /",
          agents: {
            GPTBot: { allowed: false, matchedRule: "Disallow: /", crawlDelay: null, group: "specific", userAgent: "GPTBot" },
            "OAI-SearchBot": { allowed: true, matchedRule: "Allow: /", crawlDelay: null, group: "wildcard", userAgent: "OAI-SearchBot" },
            "ChatGPT-User": { allowed: true, matchedRule: "Allow: /", crawlDelay: null, group: "wildcard", userAgent: "ChatGPT-User" },
          },
        },
        probes: {
          gptbot: {
            id: "gptbot",
            name: "GPTBot",
            role: "training",
            userAgent: "GPTBot",
            declaredPolicy: "Blocked",
            observedHttp: { status: 200, blocked: false, challenge: false, bytes: 1200, matchesBaseline: true },
            enforcementGap: true,
          },
        },
      }),
    );
    const blockedRows = buildAgentMatrix(blockedScan);
    expect(filterAgentMatrix(blockedRows, "blocked").some((row) => row.id === "gptbot")).toBe(true);
    expect(filterAgentMatrix(blockedRows, "gap").some((row) => row.id === "gptbot")).toBe(true);
    const summary = buildCopySummary(scan);
    expect(summary).toContain("AgentX executive audit for example.com");
    expect(summary).toContain("Open agents:");
    expect(summary).toContain("McCann Digital");
  });
});
