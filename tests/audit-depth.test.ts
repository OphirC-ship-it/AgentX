import { describe, expect, it } from "vitest";
import { buildAuditDepth, executiveAuditDepth } from "@/lib/audit-depth";
import { EXECUTIVE_JARGON } from "@/lib/executive-report";
import { toTeaser } from "@/lib/scoring";
import type { ReliabilityReport, ScanRecord } from "@/lib/types";

const reliability: ReliabilityReport = {
  baseline: {
    status: 200,
    finalUrl: "https://example.com/",
    redirected: false,
    contentType: "text/html",
    textLength: 1200,
    title: "Example",
    headings: ["Example"],
    bytes: 2000,
    latencyMs: 40,
    setCookie: false,
    textSample: "Example page",
  },
  probes: [
    {
      id: "chatgpt-user",
      name: "ChatGPT-User",
      role: "user",
      userAgent: "ChatGPT-User",
      declaredPolicy: "Allowed",
      robotsTxt: "Allowed",
      contentSignal: null,
      xRobotsTag: null,
      edge: {
        cfRay: "abc",
        cfMitigated: null,
        server: "cloudflare",
        challenge: false,
        challengeReasons: [],
        wafVendor: "Cloudflare",
      },
      fingerprint: {
        status: 200,
        finalUrl: "https://example.com/",
        redirected: false,
        contentType: "text/html",
        textLength: 1200,
        title: "Example",
        headings: ["Example"],
        bytes: 2000,
        latencyMs: 42,
        setCookie: false,
        textSample: "Example page",
      },
      textRatio: 1,
      titleMatch: true,
      headingOverlapPct: 100,
      similarityPct: 98,
      verdict: "identical",
      summary: "Served identical content (98% parity with human browser).",
    },
  ],
  markdownProbe: {
    id: "markdown-negotiation",
    name: "Markdown negotiation",
    role: "markdown",
    userAgent: "ChatGPT-User",
    declaredPolicy: "Allowed",
    robotsTxt: "Allowed",
    contentSignal: null,
    xRobotsTag: null,
    edge: {
      cfRay: null,
      cfMitigated: null,
      server: null,
      challenge: false,
      challengeReasons: [],
      wafVendor: null,
    },
    fingerprint: {
      status: 200,
      finalUrl: "https://example.com/",
      redirected: false,
      contentType: "text/html",
      textLength: 1200,
      title: "Example",
      headings: ["Example"],
      bytes: 2000,
      latencyMs: 30,
      setCookie: false,
      textSample: "Example page",
    },
    textRatio: 1,
    titleMatch: true,
    headingOverlapPct: 100,
    similarityPct: 98,
    verdict: "identical",
    summary: "Served identical content (98% parity with human browser).",
  },
  discovery: {
    markdownNegotiation: {
      requested: true,
      contentType: "text/html",
      markdownTokens: null,
      redirectedToMarkdown: false,
      finalUrl: "https://example.com/",
      servedMarkdown: false,
    },
    markdownAlternates: [
      { source: "/index.md", href: "https://example.com/index.md", present: false, status: 404 },
      { source: "/llms.txt", href: "https://example.com/llms.txt", present: false, status: 404 },
    ],
    mcpEndpoints: [
      {
        url: "https://example.com/.well-known/mcp.json",
        present: false,
        status: 404,
        contentType: null,
        via: "well-known-mcp-json",
      },
      {
        url: "https://example.com/mcp",
        present: false,
        status: 404,
        contentType: null,
        via: "mcp-path",
      },
    ],
    linkHeaders: [],
    htmlHints: [],
    redirectedToAgentSurface: false,
  },
  repeats: [
    {
      identity: "Human Browser",
      visit1: {
        status: 200,
        finalUrl: "https://example.com/",
        bytes: 2000,
        latencyMs: 40,
        setCookie: false,
        challenge: false,
        textSample: "Example page",
      },
      visit2: {
        status: 200,
        finalUrl: "https://example.com/",
        bytes: 2000,
        latencyMs: 36,
        setCookie: false,
        challenge: false,
        textSample: "Example page",
      },
      visit1VsVisit2SimilarityPct: 100,
      latencyDeltaMs: -4,
      verdict: "consistent",
      summary: "Human Browser stayed consistent across both visits (100% content parity).",
    },
  ],
  executiveSummary: "Verified across human browser and AI assistants. Consistent on repeat visits. Same content served.",
  markdownOrMcpDetected: false,
  softBlockDetected: false,
  repeatIssueDetected: false,
};

const scan: ScanRecord = {
  id: "scan-depth",
  url: "https://example.com/",
  createdAt: "2026-12-22T12:00:00.000Z",
  latencyMs: 2400,
  status: "ok",
  error: null,
  overallScore: 88,
  subScores: { access: 90, readability: 88, metadata: 80, discovery: 20, policy: 100 },
  highlights: [],
  agents: [],
  diagnostics: {
    tlsPool: {
      hostname: "example.com",
      port: 443,
      totalIps: 2,
      healthyIps: 2,
      brokenIps: 0,
      estimatedFailureRatePct: 0,
      results: [
        {
          ip: "1.1.1.1",
          family: "IPv4",
          status: "ok",
          subjectCN: "example.com",
          sanList: ["example.com"],
          issuer: "Test CA",
          validTo: "2027-01-01",
          errorDetail: null,
        },
        {
          ip: "1.0.0.1",
          family: "IPv4",
          status: "ok",
          subjectCN: "example.com",
          sanList: ["example.com"],
          issuer: "Test CA",
          validTo: "2027-01-01",
          errorDetail: null,
        },
      ],
      diagnosis: null,
    },
    wwwTlsPool: null,
    deepDiagnostics: [],
    healthySummary: "All nodes healthy",
  },
  journey: {
    steps: [
      {
        index: 1,
        label: "Homepage",
        url: "https://example.com/",
        path: "/",
        status: 200,
        latencyMs: 40,
        title: "Example",
        textLength: 1200,
        jsShell: false,
        challenge: false,
        challengeReasons: [],
        loginWall: false,
        buttons: ["Contact"],
        ctas: ["Contact"],
        forms: [],
        progression: "ok",
        summary: "Readable",
        agentCanProgress: true,
      },
      {
        index: 2,
        label: "About",
        url: "https://example.com/about",
        path: "/about",
        status: 200,
        latencyMs: 35,
        title: "About",
        textLength: 800,
        jsShell: false,
        challenge: false,
        challengeReasons: [],
        loginWall: false,
        buttons: [],
        ctas: [],
        forms: [{ action: "/contact", method: "post", fields: ["email"], labeledFields: 1 }],
        progression: "ok",
        summary: "Readable",
        agentCanProgress: true,
      },
    ],
    summary: "Walked 2 pages",
    navigableCount: 2,
    totalSteps: 2,
  },
  signals: {
    url: "https://example.com/",
    http: {
      finalUrl: "https://example.com/",
      status: 200,
      redirected: false,
      headers: { server: "cloudflare", "cf-ray": "abc" },
      xRobotsTag: null,
      contentSignal: null,
      cacheControl: null,
      securityHeaders: [],
      challenge: false,
      challengeReasons: [],
      server: "cloudflare",
      contentType: "text/html",
      bytes: 2000,
      latencyMs: 40,
    },
    html: null,
    robots: {
      present: true,
      status: 200,
      sitemaps: [],
      rawPreview: "User-agent: *\nAllow: /\nUser-agent: GPTBot\nDisallow: /",
      agents: {},
    },
    llms: {
      llmsTxt: { present: false, status: 404, structured: false, hasTitle: false, linkCount: 0, bytes: 0 },
      llmsFullTxt: { present: false, status: 404, bytes: 0 },
    },
    discovery: {
      mcp: { present: false, status: 404, contentType: null, validJson: false, bytes: 0 },
      aiPlugin: { present: false, status: 404, contentType: null, validJson: false, bytes: 0 },
      agentJson: { present: false, status: 404, contentType: null, validJson: false, bytes: 0 },
      openApi: { present: false, status: 404, contentType: null, validJson: false, bytes: 0 },
      swagger: { present: false, status: 404, contentType: null, validJson: false, bytes: 0 },
      searchForAgents: {
        present: false,
        ready: false,
        advertised: false,
        status: 404,
        contentType: null,
        note: "missing",
      },
      sitemap: { present: false, status: 404, url: null, source: null },
    },
    probes: {
      "chatgpt-user": {
        id: "chatgpt-user",
        name: "ChatGPT-User",
        role: "user",
        userAgent: "ChatGPT-User",
        declaredPolicy: "Allowed",
        observedHttp: { status: 200, blocked: false, challenge: false, bytes: 2000, matchesBaseline: true },
        enforcementGap: false,
      },
    },
    reliability,
    errors: [],
  },
  reliability,
  requesterIp: null,
};

describe("audit depth ledger", () => {
  it("counts live checks from recorded scan evidence and keeps optional discovery unpenalized", () => {
    const depth = buildAuditDepth(scan);
    expect(depth.strip.liveChecks).toBeGreaterThan(15);
    expect(depth.strip.identitiesSimulated).toBe(2);
    expect(depth.strip.repeatVisits).toBe(2);
    expect(depth.strip.internalPagesWalked).toBe(1);
    expect(depth.strip.dnsSslNodesVerified).toBe(2);
    expect(depth.strip.scanDurationMs).toBe(2400);
    expect(depth.pillars.find((pillar) => pillar.id === "infrastructure")?.status).toBe("Verified");
    expect(depth.pillars.find((pillar) => pillar.id === "discovery")?.status).toBe("Optional");
    expect(depth.pillars.find((pillar) => pillar.id === "parity")?.found).toMatch(/98%/);
    expect(depth.ledger.some((row) => row.target === "/robots.txt" && row.count === 2)).toBe(true);
    expect(depth.ledger.some((row) => row.target.includes("mcp.json"))).toBe(true);
    expect(depth.ledger.some((row) => row.layer === "Repeat-visit consistency")).toBe(true);
  });

  it("keeps executive depth copy jargon-free and puts a compact strip on the teaser", () => {
    const depth = buildAuditDepth(scan);
    const blob = depth.pillars.flatMap((pillar) => [pillar.label, pillar.tested, pillar.found, pillar.status]).join("\n");
    expect(blob).not.toMatch(EXECUTIVE_JARGON);
    const teaser = toTeaser({ ...scan, auditDepth: depth });
    expect(teaser.auditDepth?.strip.liveChecks).toBe(depth.strip.liveChecks);
    expect(teaser.auditDepth?.pillars).toHaveLength(6);
    expect(executiveAuditDepth(teaser)?.strip.identitiesSimulated).toBe(2);
    expect(JSON.stringify(teaser.auditDepth).length).toBeLessThan(8_000);
  });
});
