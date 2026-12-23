import { describe, expect, it } from "vitest";
import { scoreSignals, toTeaser } from "@/lib/scoring";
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
        formCount: 0,
        inputCount: 0,
        submitCount: 0,
        mailto: [],
        tel: [],
        summary: "No HTML lead/contact form, email link, or phone link detected.",
      },
    },
    robots: {
      present: true,
      status: 200,
      sitemaps: ["https://example.com/sitemap.xml"],
      rawPreview: "User-agent: *\nAllow: /",
      agents: {
        GPTBot: { allowed: true, matchedRule: "Allow: /", crawlDelay: null, group: "wildcard", userAgent: "GPTBot" },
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
        present: false,
        ready: false,
        advertised: false,
        status: 404,
        contentType: null,
        note: "No Cloudflare Search for Agents endpoint was detected at /.well-known/search.",
      },
      sitemap: { present: true, status: 200, url: "https://example.com/sitemap.xml", source: "default" },
    },
    errors: [],
    ...overrides,
  };
}

describe("scoring engine", () => {
  it("scores an open, readable site highly", () => {
    const result = scoreSignals(baseSignals());
    expect(result.getInScore).toBeGreaterThanOrEqual(70);
    expect(result.actionScore).toBeLessThan(result.getInScore);
    expect(result.overallScore).toBe(Math.round((result.getInScore + result.actionScore) / 2));
    expect(result.subScores.access).toBeGreaterThan(70);
    expect(result.agents.find((agent) => agent.id === "gptbot")?.status).toBe("Works");
  });

  it("drops the score and blocks agents when a challenge page is detected", () => {
    const signals = baseSignals();
    signals.http.challenge = true;
    signals.http.status = 403;
    signals.http.challengeReasons = ["HTTP 403 forbidden"];
    const result = scoreSignals(signals);
    expect(result.overallScore).toBeLessThan(40);
    expect(result.agents.every((agent) => agent.status === "Blocked")).toBe(true);
  });

  it("does not reduce access or overall score when only training crawlers are blocked", () => {
    const open = scoreSignals(baseSignals());
    const signals = baseSignals();
    signals.robots.agents.GPTBot = {
      allowed: false,
      matchedRule: "Disallow: /",
      crawlDelay: null,
      group: "specific",
      userAgent: "GPTBot",
    };
    signals.robots.agents.ClaudeBot = {
      allowed: false,
      matchedRule: "Disallow: /",
      crawlDelay: null,
      group: "specific",
      userAgent: "ClaudeBot",
    };
    signals.robots.rawPreview = "User-agent: GPTBot\nDisallow: /\nUser-agent: ClaudeBot\nDisallow: /\nUser-agent: *\nAllow: /";
    signals.robots.agents["OAI-SearchBot"] = {
      allowed: true,
      matchedRule: "Allow: /",
      crawlDelay: null,
      group: "wildcard",
      userAgent: "OAI-SearchBot",
    };
    signals.robots.agents["Claude-User"] = {
      allowed: true,
      matchedRule: "Allow: /",
      crawlDelay: null,
      group: "wildcard",
      userAgent: "Claude-User",
    };
    const blockedTraining = scoreSignals(signals);
    expect(blockedTraining.subScores.access).toBe(open.subScores.access);
    expect(blockedTraining.overallScore).toBe(open.overallScore);
    expect(blockedTraining.agents.find((agent) => agent.id === "gptbot")?.recommendations.join(" ")).not.toMatch(/Allow GPTBot/);
  });

  it("marks crawlers blocked when robots.txt disallows them", () => {
    const signals = baseSignals();
    signals.robots.agents.GPTBot = {
      allowed: false,
      matchedRule: "Disallow: /",
      crawlDelay: null,
      group: "specific",
      userAgent: "GPTBot",
    };
    const result = scoreSignals(signals);
    const gpt = result.agents.find((agent) => agent.id === "gptbot");
    expect(gpt?.status).toBe("Blocked");
    expect(gpt?.blockedAt).toContain("robots.txt");
  });

  it("strips evidence from the public teaser payload", () => {
    const scored = scoreSignals(baseSignals());
    const scan: ScanRecord = {
      id: "scan-1",
      url: "https://example.com/",
      createdAt: new Date().toISOString(),
      latencyMs: 100,
      status: "ok",
      error: null,
      overallScore: scored.overallScore,
      subScores: scored.subScores,
      highlights: scored.highlights,
      agents: scored.agents,
      signals: baseSignals(),
      requesterIp: "1.1.1.1",
    };
    const teaser = toTeaser(scan);
    expect(teaser.locked).toBe(true);
    expect(teaser.agents[0]).not.toHaveProperty("fails");
    expect(teaser).not.toHaveProperty("signals");
  });
});
