import { describe, expect, it } from "vitest";
import { buildBottomLine, buildDoDont, buildItTickets, buildPillars } from "@/lib/executive-report";
import type { ScanRecord } from "@/lib/types";

const scan: ScanRecord = {
  id: "scan-exec",
  url: "https://leumipartners.com/",
  createdAt: "2026-12-22T12:00:00.000Z",
  latencyMs: 800,
  status: "ok",
  error: null,
  overallScore: 97,
  subScores: { access: 100, readability: 100, metadata: 86, discovery: 20, policy: 100 },
  highlights: ["Overall agent readiness is 97/100."],
  agents: [
    {
      id: "oai-searchbot",
      name: "OAI-SearchBot",
      vendor: "OpenAI",
      userAgents: ["OAI-SearchBot"],
      status: "Works",
      summary: "Open",
      works: [],
      fails: [],
      blockedAt: null,
      recommendations: [],
      robots: { allowed: true, matchedRule: "Allow: /", crawlDelay: null, group: "wildcard", userAgent: "OAI-SearchBot" },
      declaredPolicy: "Allowed",
      observedHttp: { status: 200, blocked: false, challenge: false, bytes: 1000, matchesBaseline: true },
    },
    {
      id: "gptbot",
      name: "GPTBot",
      vendor: "OpenAI",
      userAgents: ["GPTBot"],
      status: "Blocked",
      summary: "Blocked",
      works: [],
      fails: [],
      blockedAt: "robots.txt",
      recommendations: [],
      robots: { allowed: false, matchedRule: "Disallow: /", crawlDelay: null, group: "specific", userAgent: "GPTBot" },
      declaredPolicy: "Blocked",
      observedHttp: { status: 200, blocked: false, challenge: false, bytes: 1000, matchesBaseline: true },
      enforcementGap: true,
    },
  ],
  actionability: {
    formCount: 0,
    inputCount: 0,
    submitCount: 0,
    mailto: ["info@leumipartners.com"],
    tel: ["+972"],
    summary: "No form",
  },
  journey: {
    steps: [
      {
        index: 1,
        label: "Homepage",
        url: "https://leumipartners.com/",
        path: "/",
        status: 200,
        latencyMs: 100,
        title: "Home",
        textLength: 1200,
        jsShell: false,
        challenge: false,
        challengeReasons: [],
        loginWall: false,
        buttons: ["Contact"],
        ctas: ["Contact"],
        forms: [],
        progression: "ok",
        summary: "1 CTAs found",
        agentCanProgress: true,
      },
    ],
    summary: "Homepage (200 OK)",
    navigableCount: 1,
    totalSteps: 1,
  },
  signals: {
    url: "https://leumipartners.com/",
    http: {
      finalUrl: "https://leumipartners.com/",
      status: 200,
      redirected: false,
      headers: {},
      xRobotsTag: null,
      contentSignal: null,
      cacheControl: null,
      securityHeaders: [],
      challenge: false,
      challengeReasons: [],
      server: "nginx",
      contentType: "text/html",
      bytes: 1000,
      latencyMs: 100,
    },
    html: {
      title: "Home",
      metaDescription: "Home",
      textLength: 1200,
      htmlLength: 4000,
      textDensity: 0.3,
      scriptCount: 1,
      jsShell: false,
      landmarks: ["header", "nav", "main"],
      jsonLdCount: 1,
      jsonLdTypes: ["Organization"],
      openGraph: ["og:title"],
      hasCanonical: true,
      lang: "he",
      h1Count: 1,
      linkCount: 10,
      imageCount: 1,
      imagesMissingAlt: 0,
      unlabeledControls: 0,
      openApiHints: [],
      actionability: {
        formCount: 0,
        inputCount: 0,
        submitCount: 0,
        mailto: ["info@leumipartners.com"],
        tel: ["+972"],
        summary: "No form",
      },
    },
    robots: {
      present: true,
      status: 200,
      sitemaps: [],
      rawPreview: "User-agent: GPTBot\nDisallow: /",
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
      searchForAgents: { present: false, ready: false, advertised: false, status: 404, contentType: null, note: "missing" },
      sitemap: { present: true, status: 200, url: "https://leumipartners.com/sitemap.xml", source: "default" },
    },
    errors: [],
  },
  requesterIp: null,
};

describe("executive report builders", () => {
  it("writes a CEO bottom line and reassures on training blocks", () => {
    const bottom = buildBottomLine(scan);
    expect(bottom.working.join(" ")).toMatch(/reach|navigable|readable/i);
    expect(bottom.blocking.join(" ")).toMatch(/lead form/i);
    const decision = buildDoDont(scan);
    expect(decision.leave.join(" ")).toMatch(/training crawler/i);
    expect(buildPillars(scan)).toHaveLength(4);
    expect(buildItTickets(scan).some((ticket) => ticket.ticket.includes("Business impact"))).toBe(true);
  });

  it("surfaces a TLS warning on the free preview bottom line", () => {
    const bottom = buildBottomLine(
      { ...scan, diagnostics: null },
      {
        hasIssues: true,
        tlsHealthy: false,
        warnings: [
          {
            issueType: "tls-partial",
            severity: "high",
            headline: "20% of AI agents hit a broken SSL server",
            explanation: "One origin IP presented the wrong certificate.",
          },
        ],
      },
    );
    expect(bottom.blocking.join(" ")).toMatch(/broken SSL/i);
  });
});
