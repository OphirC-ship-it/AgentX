import { describe, expect, it } from "vitest";
import { buildAgentDiscovery, parseLinkHeader } from "@/lib/agent-discovery";
import { buildDifferentialProbe, fingerprintResponse } from "@/lib/probe-diff";
import { buildRepeatResult, classifyRepeatability, snapshotVisit } from "@/lib/repeat-probe";
import { executiveReliabilitySummary } from "@/lib/reliability";
import { LIVE_UA_PROBES } from "@/lib/ua-probe";

const browserHtml = `<!doctype html>
<html>
  <head><title>Acme Coffee</title></head>
  <body>
    <h1>Fresh coffee for offices</h1>
    <h2>Same-day delivery</h2>
    <p>Acme Coffee roasts beans every morning and delivers to offices across the city. Order a tasting box, book a barista visit, or subscribe for weekly bags.</p>
  </body>
</html>`;

const challengeHtml = `<!doctype html>
<html>
  <head><title>Just a moment...</title></head>
  <body>
    <h1>Just a moment...</h1>
    <p>Checking your browser before accessing the site. Enable JavaScript and cookies to continue.</p>
    <div class="cf-turnstile"></div>
  </body>
</html>`;

function response(overrides: Partial<Parameters<typeof fingerprintResponse>[0] & object> = {}) {
  return {
    status: 200,
    finalUrl: "https://acme.example/",
    redirected: false,
    headers: { "content-type": "text/html; charset=utf-8" },
    body: browserHtml,
    bytes: browserHtml.length,
    latencyMs: 40,
    setCookies: [],
    ...overrides,
  };
}

describe("differential probe reliability", () => {
  it("flags a soft-200 Cloudflare interstitial against a full browser page", () => {
    const baseline = fingerprintResponse(response());
    const probe = buildDifferentialProbe({
      id: "chatgpt-user",
      name: "ChatGPT-User",
      role: "user",
      userAgent: "ChatGPT-User",
      declaredPolicy: "Allowed",
      robotsTxt: "Allowed",
      contentSignal: null,
      xRobotsTag: null,
      baseline,
      response: response({
        body: challengeHtml,
        bytes: challengeHtml.length,
        headers: {
          "content-type": "text/html; charset=utf-8",
          server: "cloudflare",
          "cf-ray": "abc123",
          "cf-mitigated": "challenge",
        },
      }),
    });

    expect(probe.verdict).toBe("soft_blocked");
    expect(probe.similarityPct ?? 100).toBeLessThan(50);
    expect(probe.summary).toMatch(/Allowed in robots\.txt/);
    expect(probe.summary).toMatch(/soft block/i);
    expect(probe.edge.cfRay).toBe("abc123");
  });

  it("detects markdown negotiation and MCP discovery from headers and well-known files", () => {
    const markdown = response({
      headers: {
        "content-type": "text/markdown; charset=utf-8",
        "x-markdown-tokens": "128",
        link: '</.well-known/mcp.json>; rel="mcp"',
      },
      body: "# Acme Coffee\n\nFresh coffee for offices.",
      finalUrl: "https://acme.example/",
    });
    const baseline = fingerprintResponse(response());
    const probe = buildDifferentialProbe({
      id: "markdown-negotiation",
      name: "Markdown negotiation",
      role: "markdown",
      userAgent: "ChatGPT-User",
      declaredPolicy: "Allowed",
      robotsTxt: "Allowed",
      contentSignal: null,
      xRobotsTag: null,
      baseline,
      response: markdown,
      markdownNative: true,
    });
    expect(probe.verdict).toBe("markdown_native");

    const discovery = buildAgentDiscovery({
      origin: "https://acme.example",
      homepage: response({
        headers: {
          "content-type": "text/html",
          link: '</.well-known/mcp.json>; rel="mcp", </openapi.json>; rel="service-desc"',
        },
        body: `${browserHtml}<link rel="alternate" type="text/markdown" href="/index.md">`,
      }),
      markdownResponse: markdown,
      fetches: [
        {
          url: "https://acme.example/.well-known/mcp.json",
          via: "well-known-mcp-json",
          result: {
            url: "https://acme.example/.well-known/mcp.json",
            finalUrl: "https://acme.example/.well-known/mcp.json",
            status: 200,
            headers: { "content-type": "application/json" },
            body: '{"mcpVersion":"1.0","name":"acme"}',
            bytes: 32,
            redirected: false,
            latencyMs: 12,
            setCookies: [],
          },
        },
      ],
    });

    expect(parseLinkHeader('</.well-known/mcp.json>; rel="mcp"')[0]).toEqual({
      href: "/.well-known/mcp.json",
      rel: "mcp",
    });
    expect(discovery.markdownNegotiation.servedMarkdown).toBe(true);
    expect(discovery.markdownNegotiation.markdownTokens).toBe("128");
    expect(discovery.mcpEndpoints.some((item) => item.present && item.url.includes("mcp.json"))).toBe(true);
    expect(discovery.redirectedToAgentSurface).toBe(true);
  });

  it("classifies first-visit vs second-visit variance", () => {
    const ok = snapshotVisit(response());
    const limited = snapshotVisit(response({ status: 429, body: "Too Many Requests", bytes: 17 }));
    const challenged = snapshotVisit(
      response({
        status: 403,
        body: challengeHtml,
        bytes: challengeHtml.length,
        setCookies: ["cf_clearance=ok; Path=/"],
        headers: { "content-type": "text/html", "cf-mitigated": "challenge" },
      }),
    );

    expect(classifyRepeatability(ok, limited, 10)).toBe("rate_limited_second_hit");
    expect(classifyRepeatability(challenged, ok, 12)).toBe("cookie_gated");
    expect(classifyRepeatability(ok, ok, 98)).toBe("consistent");

    const rateLimited = buildRepeatResult(
      "ChatGPT-User",
      response(),
      response({ status: 429, body: "Too Many Requests", bytes: 17, latencyMs: 20 }),
    );
    const cookieGated = buildRepeatResult(
      "Human Browser",
      response({
        status: 403,
        body: challengeHtml,
        bytes: challengeHtml.length,
        setCookies: ["session=1; Path=/"],
        headers: { "content-type": "text/html", "cf-mitigated": "challenge" },
      }),
      response({ latencyMs: 35 }),
    );
    const consistent = buildRepeatResult("Human Browser", response(), response({ latencyMs: 38 }));

    expect(rateLimited.verdict).toBe("rate_limited_second_hit");
    expect(cookieGated.verdict).toBe("cookie_gated");
    expect(consistent.verdict).toBe("consistent");
    expect(consistent.visit1VsVisit2SimilarityPct).toBeGreaterThanOrEqual(90);
  });

  it("covers the requested live identities and keeps executive reliability copy jargon-free", () => {
    expect(LIVE_UA_PROBES.map((item) => item.name)).toEqual([
      "GPTBot",
      "OAI-SearchBot",
      "ChatGPT-User",
      "Claude-SearchBot",
      "ClaudeBot",
      "Claude-User",
      "Claude-Agent",
      "Perplexity-User",
      "PerplexityBot",
      "Googlebot",
      "Google-Agent",
      "Meta-ExternalAgent",
      "Meta-ExternalFetcher",
      "Bingbot",
      "Applebot",
      "CCBot",
      "MistralAI-User",
    ]);
    expect(LIVE_UA_PROBES.some((item) => item.userAgent === "Google-Extended")).toBe(false);
    expect(LIVE_UA_PROBES.some((item) => /grok|xai-bot|hatchfeed/i.test(item.userAgent))).toBe(false);
    expect(
      executiveReliabilitySummary({
        softBlockDetected: false,
        degraded: false,
        repeatIssueDetected: false,
        markdownOrMcpDetected: false,
        repeats: [],
      }),
    ).toMatch(/Verified across human browser/);
    expect(
      executiveReliabilitySummary({
        softBlockDetected: true,
        degraded: false,
        repeatIssueDetected: false,
        markdownOrMcpDetected: false,
        repeats: [],
      }),
    ).toMatch(/different or blocked page/);
  });
});
