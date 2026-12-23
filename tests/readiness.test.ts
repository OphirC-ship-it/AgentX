import { describe, expect, it } from "vitest";
import { analyzeHtml } from "@/lib/html";
import { buildReadiness, oneLiners, scoreActionReadiness } from "@/lib/readiness";
import { scoreSignals } from "@/lib/scoring";
import { detectMuseVendor, buildMuseReadyReport, museTechBrief, MUSE_PLAYBOOKS } from "@/lib/muse-ready";
import { findLeadUrl, linuxDesktopChromeUa } from "@/lib/browser-visit";
import { buildVisitorReport } from "@/lib/visitors";
import { buildSpotlightActions } from "@/lib/executive-report";
import { buildCavemanActions, cavemanVisibleBlob, CAVEMAN_JARGON } from "@/lib/caveman-report";
import type { ScanRecord, ScanSignals } from "@/lib/types";

function signals(overrides: Partial<ScanSignals> = {}): ScanSignals {
  return {
    url: "https://dealer.example/",
    http: {
      finalUrl: "https://dealer.example/",
      status: 200,
      redirected: false,
      headers: {},
      xRobotsTag: null,
      contentSignal: null,
      cacheControl: null,
      securityHeaders: ["strict-transport-security"],
      challenge: false,
      challengeReasons: [],
      server: "nginx",
      contentType: "text/html",
      bytes: 1200,
      latencyMs: 80,
    },
    html: {
      title: "Dealer",
      metaDescription: "Cars",
      textLength: 1400,
      htmlLength: 4000,
      textDensity: 0.3,
      scriptCount: 1,
      jsShell: false,
      landmarks: ["header", "nav", "main", "footer"],
      jsonLdCount: 1,
      jsonLdTypes: ["WebSite"],
      openGraph: ["og:title"],
      hasCanonical: true,
      lang: "he",
      h1Count: 1,
      linkCount: 8,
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
    robots: { present: true, status: 200, sitemaps: [], rawPreview: "User-agent: *\nAllow: /", agents: {} },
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
      searchForAgents: { present: false, ready: false, advertised: false, status: 404, contentType: null, note: "none" },
      sitemap: { present: false, status: 404, url: null, source: null },
    },
    errors: [],
    ...overrides,
  };
}

describe("two-metric readiness", () => {
  it("keeps get-in high when agents can read the page but cannot finish a task", () => {
    const scored = scoreSignals(signals());
    expect(scored.getInScore).toBeGreaterThanOrEqual(70);
    expect(scored.actionScore).toBeLessThan(50);
    expect(scored.readiness.oneLinerHe).toBe("סוכנים מגיעים אלייך, אבל הולכים למתחרה כדי לסגור");
    expect(scored.readiness.checks).toHaveLength(4);
    expect(scored.readiness.checks.every((check) => check.tested && check.expected && check.why && check.found)).toBe(true);
  });

  it("raises the action score when structured offers, contact paths, and interfaces exist", () => {
    const rich = signals();
    rich.html!.jsonLdTypes = ["Product", "Offer"];
    rich.html!.bookingLinks = ["Book a test drive"];
    rich.html!.actionability = {
      formCount: 1,
      inputCount: 3,
      submitCount: 1,
      mailto: ["sales@dealer.example"],
      tel: ["+97230000000"],
      summary: "form",
    };
    rich.discovery.mcp.present = true;
    rich.discovery.openApi.present = true;
    rich.llms.llmsTxt = { present: true, status: 200, structured: true, hasTitle: true, linkCount: 2, bytes: 40, actionHints: true };
    const action = scoreActionReadiness(rich, {
      markdownServed: true,
      journey: {
        summary: "ok",
        navigableCount: 1,
        totalSteps: 1,
        steps: [
          {
            index: 1,
            label: "Home",
            url: "https://dealer.example/",
            path: "/",
            status: 200,
            latencyMs: 20,
            title: "Dealer",
            textLength: 900,
            jsShell: false,
            challenge: false,
            challengeReasons: [],
            loginWall: false,
            buttons: ["Book"],
            ctas: ["Book a test drive"],
            forms: [{ action: "/lead", method: "post", fields: ["name", "phone"], labeledFields: 2 }],
            progression: "ok",
            summary: "open",
            agentCanProgress: true,
          },
        ],
      },
    });
    expect(action.score).toBeGreaterThanOrEqual(80);
  });

  it("writes a combined one-liner for each score pair", () => {
    expect(oneLiners(86, 31).he).toContain("מתחרה");
    expect(oneLiners(90, 88).en).toMatch(/get things done/);
    expect(oneLiners(20, 80).en).toMatch(/stuck at the door/);
    expect(oneLiners(20, 20).en).toMatch(/cannot get in/);
  });

  it("lowers get-in when Muse sees a challenge", () => {
    const base = buildReadiness(signals(), 86);
    const muse = buildMuseReadyReport({
      detection: detectMuseVendor({ headers: { "cf-ray": "abc" }, cookies: ["__cf_bm=1"], body: "", cname: null }),
      profiles: [
        {
          id: "desktop-chrome",
          label: "Desktop Chrome",
          homepage: { url: "https://dealer.example/", status: 200, challenge: false, blocked: false, reasons: [] },
          lead: null,
        },
        {
          id: "headless",
          label: "Headless browser",
          homepage: { url: "https://dealer.example/", status: 403, challenge: true, blocked: true, reasons: ["HTTP 403 forbidden"] },
          lead: null,
        },
      ],
      leadUrl: null,
    });
    const adjusted = buildReadiness(signals(), 86, { muse });
    expect(adjusted.getIn).toBeLessThan(base.getIn);
    expect(muse.profileMismatch).toBe(true);
    expect(muse.honesty).toMatch(/cannot sign/i);
  });
});

describe("muse vendor playbooks", () => {
  it("detects vendors from headers, cookies, and DNS without inventing a signed confirmation", () => {
    expect(detectMuseVendor({ headers: { "cf-ray": "ray" }, cookies: [], body: "" }).vendorId).toBe("cloudflare");
    expect(detectMuseVendor({ headers: { "x-shopid": "1" }, cookies: [], body: "" }).vendorId).toBe("shopify");
    expect(detectMuseVendor({ headers: {}, cookies: ["_abck=1"], body: "" }).vendorId).toBe("akamai");
    expect(detectMuseVendor({ headers: { "x-amz-cf-id": "1" }, cookies: [], body: "" }).vendorId).toBe("aws");
    expect(detectMuseVendor({ headers: { "x-served-by": "cache-fra" }, cookies: [], body: "" }).vendorId).toBe("fastly");
    expect(detectMuseVendor({ headers: {}, cookies: ["visid_incap_1=1"], body: "" }).vendorId).toBe("imperva");
    expect(detectMuseVendor({ headers: {}, cookies: ["_px3=1"], body: "" }).vendorId).toBe("human");
    expect(detectMuseVendor({ headers: { "x-datadome": "protected" }, cookies: [], body: "" }).vendorId).toBe("datadome");
    expect(detectMuseVendor({ headers: {}, cookies: [], body: "", cname: "example.cloudflare.net" }).vendorId).toBe("cloudflare");
  });

  it("gives each vendor documented steps, a keep-on list, and official links", () => {
    for (const playbook of Object.values(MUSE_PLAYBOOKS)) {
      expect(playbook.steps.length).toBeGreaterThan(1);
      expect(playbook.keepOn.length).toBeGreaterThan(0);
      expect(playbook.verify.length).toBeGreaterThan(0);
      expect(playbook.docs.every((doc) => doc.url.startsWith("https://"))).toBe(true);
      expect(playbook.shortHe.length).toBeGreaterThan(10);
    expect(playbook.shortHe.split("\u2066").length).toBe(playbook.shortHe.split("\u2069").length);
    }
    expect(MUSE_PLAYBOOKS.cloudflare.steps.join(" ")).toMatch(/Security > Settings/);
    expect(MUSE_PLAYBOOKS.cloudflare.steps.join(" ")).toMatch(/Bot Fight Mode cannot be skipped/);
    expect(MUSE_PLAYBOOKS.cloudflare.steps.join(" ")).toMatch(/cf\.bot_management\.verified_bot/);
    expect(MUSE_PLAYBOOKS.akamai.steps.join(" ")).toMatch(/AI fetchers and agents/);
    expect(MUSE_PLAYBOOKS.akamai.menuCertain).toBe(false);
    expect(MUSE_PLAYBOOKS.aws.steps.join(" ")).toMatch(/protection packs/);
    expect(MUSE_PLAYBOOKS.aws.steps.join(" ")).toMatch(/web_bot_auth:verified/);
    expect(MUSE_PLAYBOOKS.fastly.steps.join(" ")).toMatch(/VERIFIED-BOT\.AI-AGENT/);
    expect(MUSE_PLAYBOOKS.fastly.steps.join(" ")).toMatch(/Security > Next-Gen WAF > Rules/);
    expect(MUSE_PLAYBOOKS.imperva.steps.join(" ")).toMatch(/Website Settings/);
    expect(MUSE_PLAYBOOKS.imperva.menuCertain).toBe(true);
    expect(MUSE_PLAYBOOKS.human.steps.join(" ")).toMatch(/AI Agents Permissions/);
    expect(MUSE_PLAYBOOKS.datadome.steps.join(" ")).toMatch(/Agentic Trust > Access Control/);
    expect(MUSE_PLAYBOOKS.shopify.shortEn).toMatch(/already recognizes signed agents/);
    expect(MUSE_PLAYBOOKS.shopify.steps.join(" ")).toMatch(/Settings > Users > Security/);
    expect(MUSE_PLAYBOOKS.unknown.steps.join(" ")).toMatch(/which CDN or bot-management product/);
    expect(MUSE_PLAYBOOKS.fastly.steps.join(" ")).toMatch(/does not document a separate Web Bot Auth switch/);
    const brief = museTechBrief(
      buildMuseReadyReport({
        detection: detectMuseVendor({ headers: { "cf-ray": "ray" }, cookies: [], body: "" }),
        profiles: [],
        leadUrl: null,
      }),
    );
    expect(brief).toMatch(/developers.cloudflare.com/);
    expect(brief).toMatch(/What not to turn off/);
  });
});

describe("instinct and weekly actions", () => {
  it("reports Instinct as an ordinary browser and says whether defenses stopped it", () => {
    const report = buildVisitorReport({
      httpStatus: 200,
      challenge: false,
      instinct: {
        ran: true,
        userAgent: linuxDesktopChromeUa("131.0.6778.0"),
        viewport: { width: 800, height: 600 },
        pages: ["https://dealer.example/"],
        status: 403,
        challenge: true,
        blocked: true,
        reasons: ["HTTP 403 forbidden"],
        note: "stopped",
      },
      includeTech: true,
      lang: "he",
    });
    const card = report.cards.find((item) => item.id === "instinct");
    expect(card?.sentence).toContain("אינסטינקט נכנס כמו לקוח רגיל. השאלה היא אם ההגנות שלך עוצרות אותו");
    expect(card?.sentence).toContain("ההגנות עצרו אותו");
    expect(card?.vendor).toBe("Spear Street Technology");
    expect(card?.tech?.userAgentSent).toContain("Linux x86_64");
    expect(card?.tech?.checkedVia).toMatch(/800×600/);
  });

  it("lets weekly actions come from either metric", () => {
    const scored = scoreSignals(signals());
    const scan = {
      id: "scan",
      url: "https://dealer.example/",
      createdAt: "2026-12-23T00:00:00.000Z",
      latencyMs: 10,
      status: "ok",
      error: null,
      overallScore: scored.overallScore,
      getInScore: scored.getInScore,
      actionScore: scored.actionScore,
      readiness: scored.readiness,
      subScores: scored.subScores,
      highlights: scored.highlights,
      agents: scored.agents,
      signals: signals(),
      requesterIp: null,
      actionability: signals().html!.actionability,
    } as ScanRecord;
    const actions = buildSpotlightActions(scan);
    expect(actions.some((action) => action.id === "get-done")).toBe(true);
    const caveman = buildCavemanActions({ ...scan, locked: false }, "he");
    expect(caveman.some((action) => action.id === "finish-job")).toBe(true);
    expect(cavemanVisibleBlob({ ...scan, locked: false }, "he")).not.toMatch(CAVEMAN_JARGON);
    expect(cavemanVisibleBlob({ ...scan, locked: false }, "en")).not.toMatch(CAVEMAN_JARGON);
  });

  it("finds a same-origin lead path and a structured booking link", () => {
    expect(findLeadUrl('<a href="/contact">Contact us</a>', "https://dealer.example/")).toBe("https://dealer.example/contact");
    expect(findLeadUrl('<a href="https://other.example/cart">Cart</a>', "https://dealer.example/")).toBeNull();
    const html = analyzeHtml('<html><body><a href="/book">Book a test drive</a><script type="application/ld+json">{"@type":"Product"}</script></body></html>');
    expect(html.bookingLinks?.[0]).toMatch(/Book a test drive/);
    expect(html.jsonLdTypes).toContain("Product");
  });
});
