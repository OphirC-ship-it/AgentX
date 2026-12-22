import { describe, expect, it } from "vitest";
import { declaredPolicyFor } from "@/lib/declared-policy";
import { analyzeHtml } from "@/lib/html";
import { recoveryPlan, scanPath } from "@/lib/scan-path";
import { LIVE_UA_PROBES, observeProbe, withDeclaredPolicy } from "@/lib/ua-probe";
import type { ScanSignals } from "@/lib/types";

function signals(overrides: Partial<ScanSignals> = {}): ScanSignals {
  return {
    url: "https://example.com/",
    http: {
      finalUrl: "https://example.com/",
      status: 200,
      redirected: false,
      headers: {},
      xRobotsTag: null,
      contentSignal: null,
      cacheControl: null,
      securityHeaders: [],
      challenge: false,
      challengeReasons: [],
      server: null,
      contentType: "text/html",
      bytes: 100,
      latencyMs: 10,
    },
    html: null,
    robots: {
      present: true,
      status: 200,
      sitemaps: [],
      rawPreview: "User-agent: GPTBot\nDisallow: /\nUser-agent: *\nAllow: /",
      agents: {
        GPTBot: { allowed: false, matchedRule: "Disallow: /", crawlDelay: null, group: "specific", userAgent: "GPTBot" },
        "OAI-SearchBot": { allowed: true, matchedRule: "Allow: /", crawlDelay: null, group: "wildcard", userAgent: "OAI-SearchBot" },
      },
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
    errors: [],
    ...overrides,
  };
}

describe("live user-agent probes", () => {
  it("records declared policy, observed HTTP, and a declarative-only enforcement gap", () => {
    const target = LIVE_UA_PROBES.find((item) => item.id === "gptbot")!;
    const observed = observeProbe(
      target,
      { status: 200, headers: { "content-type": "text/html" }, body: "<html><body>Hello</body></html>", bytes: 32 },
      { status: 200, challenge: false },
    );
    const declared = declaredPolicyFor("GPTBot", signals());
    const probe = withDeclaredPolicy(observed, declared);
    expect(declared).toBe("Blocked");
    expect(probe.declaredPolicy).toBe("Blocked");
    expect(probe.observedHttp).toMatchObject({ status: 200, blocked: false, challenge: false, matchesBaseline: true });
    expect(probe.enforcementGap).toBe(true);
  });
});

describe("actionability detection", () => {
  it("detects forms and mailto-only pages", () => {
    const formPage = analyzeHtml(
      `<html><body><form action="/contact"><input name="email" /><button type="submit">Send</button></form></body></html>`,
    );
    expect(formPage.actionability.formCount).toBe(1);
    expect(formPage.actionability.inputCount).toBe(1);
    expect(formPage.actionability.submitCount).toBe(1);
    expect(formPage.actionability.summary).toContain("HTML form");

    const mailPage = analyzeHtml(`<html><body><a href="mailto:info@leumipartners.com">Email</a></body></html>`);
    expect(mailPage.actionability.formCount).toBe(0);
    expect(mailPage.actionability.mailto).toEqual(["info@leumipartners.com"]);
    expect(mailPage.actionability.summary).toBe(
      "No HTML lead/contact form detected — email link only: info@leumipartners.com.",
    );
  });
});

describe("scan link recovery", () => {
  it("builds shareable scan URLs and chooses rescan when the url query is present", () => {
    expect(scanPath("abc", "https://leumipartners.com/")).toBe(
      "/scan/abc?url=https%3A%2F%2Fleumipartners.com%2F",
    );
    expect(recoveryPlan({ status: 404, hasToken: false, urlParam: "https://leumipartners.com/" })).toBe("rescan");
    expect(recoveryPlan({ status: 404, hasToken: false, urlParam: null })).toBe("expired");
    expect(recoveryPlan({ status: 404, hasToken: true, urlParam: null })).toBe("token");
  });
});
