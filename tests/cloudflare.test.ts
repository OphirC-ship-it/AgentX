import { describe, expect, it } from "vitest";
import {
  buildCloudflareReport,
  classifySearchForAgents,
  detectBotPreferenceSync,
  detectCloudflareEdge,
  observeCloudflare,
} from "@/lib/cloudflare";
import { PERSONAL_AGENTS } from "@/lib/cloudflare-policies";
import { mergeContentSignals, parseContentSignal } from "@/lib/content-signal";
import { evaluateRobots, parseRobots } from "@/lib/robots";
import { scoreSignals, toTeaser } from "@/lib/scoring";
import type { ScanRecord, ScanSignals } from "@/lib/types";

const MANAGED_ROBOTS = `# As a condition of accessing this website, you agree to abide by the
# following content signals:
# ANY RESTRICTIONS EXPRESSED VIA CONTENT SIGNALS ARE EXPRESS RESERVATIONS OF
# RIGHTS UNDER ARTICLE 4 OF THE EUROPEAN UNION DIRECTIVE 2019/790 ON COPYRIGHT
# AND RELATED RIGHTS IN THE DIGITAL SINGLE MARKET.

# BEGIN Cloudflare Managed content

User-Agent: *
Content-signal: search=yes, ai-train=no, use=reference
Allow: /

User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: Google-Extended
Disallow: /

User-agent: CCBot
Disallow: /

User-agent: meta-externalagent
Disallow: /

User-agent: Bytespider
Disallow: /

User-agent: Meta-ExternalAgent
Disallow: /

User-agent: __usage_ai-training
Disallow: /

# END Cloudflare Managed Content
User-agent: *
Allow: /
`;

function robotsAgents(text: string): ScanSignals["robots"]["agents"] {
  const parsed = parseRobots(text);
  const agents: ScanSignals["robots"]["agents"] = {};
  for (const userAgent of [
    "OAI-SearchBot",
    "Claude-SearchBot",
    "PerplexityBot",
    "Googlebot",
    "Bingbot",
    "Applebot",
    "GPTBot",
    "ClaudeBot",
    "Google-Extended",
    "CCBot",
    "Meta-ExternalAgent",
    "Bytespider",
    "__usage_ai-training",
    "ChatGPT-User",
    "Claude-User",
    "Perplexity-User",
    "Google-Agent",
    "Meta-ExternalFetcher",
    "MistralAI-User",
  ]) {
    agents[userAgent] = evaluateRobots(parsed, userAgent, "/");
  }
  return agents;
}

function signals(overrides: Partial<ScanSignals> = {}): ScanSignals {
  const robotsText = overrides.robots?.rawPreview ?? "User-agent: *\nAllow: /\n";
  const base: ScanSignals = {
    url: "https://example.com/",
    http: {
      finalUrl: "https://example.com/",
      status: 200,
      redirected: false,
      headers: { server: "cloudflare", "cf-ray": "abc123-SJC" },
      xRobotsTag: null,
      contentSignal: null,
      cacheControl: null,
      securityHeaders: [],
      challenge: false,
      challengeReasons: [],
      server: "cloudflare",
      contentType: "text/html",
      bytes: 1200,
      latencyMs: 80,
    },
    html: null,
    robots: {
      present: true,
      status: 200,
      sitemaps: [],
      rawPreview: robotsText,
      agents: robotsAgents(robotsText),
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
        present: true,
        ready: true,
        advertised: true,
        status: 200,
        contentType: "text/markdown",
        note: "Search for Agents answered at /.well-known/search.",
      },
      sitemap: { present: false, status: 404, url: null, source: null },
    },
    errors: [],
  };
  const merged = { ...base, ...overrides, http: { ...base.http, ...overrides.http }, robots: { ...base.robots, ...overrides.robots }, discovery: { ...base.discovery, ...overrides.discovery } };
  merged.cloudflare = observeCloudflare({
    headers: merged.http.headers,
    server: merged.http.server,
    body: "",
    challengeReasons: merged.http.challengeReasons,
    contentSignalHeader: merged.http.contentSignal,
    robotsText: merged.robots.rawPreview,
    robotsDecisions: merged.robots.agents,
    search: merged.discovery.searchForAgents,
  });
  return merged;
}

describe("Content-Signal parsing", () => {
  it("parses search, ai-input, ai-train, and use values", () => {
    const parsed = parseContentSignal("search=yes, ai-input=no, ai-train=no, use=reference");
    expect(parsed.search).toBe("yes");
    expect(parsed.aiInput).toBe("no");
    expect(parsed.aiTrain).toBe("no");
    expect(parsed.use).toBe("reference");
  });

  it("accepts immediate and full use values and ignores unknown tokens", () => {
    expect(parseContentSignal("use=immediate").use).toBe("immediate");
    expect(parseContentSignal("use=full").use).toBe("full");
    expect(parseContentSignal("use=maybe, search=maybe").use).toBeNull();
  });

  it("prefers robots.txt Content-Signal lines over the HTTP header", () => {
    const merged = mergeContentSignals("User-agent: *\nContent-Signal: search=yes, ai-train=no, use=full\n", "ai-input=no");
    expect(merged.source).toBe("both");
    expect(merged.search).toBe("yes");
    expect(merged.aiTrain).toBe("no");
    expect(merged.aiInput).toBe("no");
    expect(merged.use).toBe("full");
  });
});

describe("Cloudflare detection", () => {
  it("detects Cloudflare edge headers and Turnstile markers", () => {
    const edge = detectCloudflareEdge({
      headers: { "cf-ray": "ray-1", "cf-mitigated": "challenge", server: "cloudflare" },
      server: "cloudflare",
      body: "<div class='cf-turnstile'></div>",
      challengeReasons: ["Cloudflare cf-mitigated: challenge"],
    });
    expect(edge.detected).toBe(true);
    expect(edge.cfRay).toBe("ray-1");
    expect(edge.turnstileOrChallenge).toBe(true);
  });

  it("detects Bot Preference Sync managed robots.txt blocks", () => {
    const sync = detectBotPreferenceSync(MANAGED_ROBOTS);
    expect(sync.detected).toBe(true);
    expect(sync.managedBlock).toBe(true);
    expect(sync.contentSignalsPolicy).toBe(true);
  });

  it("does not treat an ordinary robots.txt as Bot Preference Sync", () => {
    expect(detectBotPreferenceSync("User-agent: *\nDisallow: /private\n").detected).toBe(false);
  });

  it("classifies /.well-known/search responses", () => {
    const ready = classifySearchForAgents({
      status: 200,
      contentType: "text/markdown",
      body: "## https://example.com/docs (score: 0.82)\nAgent search works.",
      advertised: true,
    });
    expect(ready.present).toBe(true);
    expect(ready.ready).toBe(true);

    const indexing = classifySearchForAgents({
      status: 503,
      contentType: "text/plain",
      body: "indexing",
      advertised: true,
    });
    expect(indexing.present).toBe(true);
    expect(indexing.ready).toBe(false);

    const missing = classifySearchForAgents({
      status: 404,
      contentType: "text/html",
      body: "<html>not found</html>",
      advertised: false,
    });
    expect(missing.present).toBe(false);
  });
});

describe("Cloudflare policy categories and Personal Agents", () => {
  it("reports Search allowed and Training disallowed from a managed robots.txt block", () => {
    const report = buildCloudflareReport(
      signals({
        robots: {
          present: true,
          status: 200,
          sitemaps: [],
          rawPreview: MANAGED_ROBOTS,
          agents: robotsAgents(MANAGED_ROBOTS),
        },
      }),
    );

    const search = report.categories.find((category) => category.id === "search");
    const training = report.categories.find((category) => category.id === "training");
    const agents = report.categories.find((category) => category.id === "agents");
    expect(search?.policy).toBe("Allowed");
    expect(training?.policy).toBe("Disallowed in robots.txt");
    expect(search?.agents.find((agent) => agent.userAgent === "Applebot")?.status).toBe("Allowed");
    expect(training?.evidence.some((item) => item.includes("ai-train=no") || item.includes("__usage_ai-training"))).toBe(true);
    expect(agents?.policy).toBe("Allowed");
    expect(report.botPreferenceSync).toBe(true);
    expect(report.contentSignal.aiTrain).toBe("no");
    expect(report.contentSignal.use).toBe("reference");
  });

  it("covers the five Cloudflare Personal Agents and marks Instinct as Coming soon", () => {
    const report = buildCloudflareReport(signals());
    expect(report.personalAgents.map((agent) => agent.name)).toEqual(PERSONAL_AGENTS.map((agent) => agent.name));
    expect(report.personalAgents).toHaveLength(5);
    const instinct = report.personalAgents.find((agent) => agent.id === "instinct");
    expect(instinct?.status).toBe("Coming soon");
    expect(instinct?.comingSoon).toBe(true);
    for (const agent of report.personalAgents.filter((item) => !item.comingSoon)) {
      expect(agent.note).toMatch(/Web Bot Auth/);
      expect(agent.status).not.toBe("Coming soon");
    }
  });

  it("includes Cloudflare highlights in scoring and keeps the teaser free of raw signals", () => {
    const scored = scoreSignals(signals());
    expect(scored.highlights.some((item) => item.includes("Search policy"))).toBe(true);
    expect(scored.cloudflare.categories).toHaveLength(3);
    expect(scored.agents.some((agent) => agent.id === "googlebot")).toBe(true);

    const scan: ScanRecord = {
      id: "scan-cf",
      url: "https://example.com/",
      createdAt: new Date().toISOString(),
      latencyMs: 90,
      status: "ok",
      error: null,
      overallScore: scored.overallScore,
      subScores: scored.subScores,
      highlights: scored.highlights,
      agents: scored.agents,
      cloudflare: scored.cloudflare,
      signals: signals(),
      requesterIp: "1.1.1.1",
    };
    const teaser = toTeaser(scan);
    expect(teaser.cloudflare?.personalAgents).toHaveLength(5);
    expect(teaser).not.toHaveProperty("signals");
  });
});
