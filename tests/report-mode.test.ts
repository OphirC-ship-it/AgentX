import { describe, expect, it } from "vitest";
import { moodFromScore, buildCavemanStory, cavemanVisibleBlob, CAVEMAN_JARGON } from "@/lib/caveman-report";
import { resolveReportLang, resolveReportMode } from "@/lib/report-mode";
import { scanPath } from "@/lib/scan-path";
import { buildVisitorReport } from "@/lib/visitors";
import { LIVE_UA_PROBES } from "@/lib/ua-probe";

describe("report mode", () => {
  it("defaults to agent mode and keeps caveman in the URL", () => {
    expect(resolveReportMode(null, null)).toBe("agent");
    expect(resolveReportMode("caveman", "agent")).toBe("caveman");
    expect(resolveReportMode(null, "caveman")).toBe("caveman");
    expect(scanPath("abc", "https://example.com/", { mode: "caveman", lang: "he" })).toBe(
      "/scan/abc?url=https%3A%2F%2Fexample.com%2F&mode=caveman&lang=he",
    );
    expect(scanPath("abc", "https://example.com/")).toBe("/scan/abc?url=https%3A%2F%2Fexample.com%2F");
  });

  it("resolves language from the URL, then storage, then the browser", () => {
    expect(resolveReportLang("en", "he", "he-IL")).toBe("en");
    expect(resolveReportLang(null, "he", "en-US")).toBe("he");
    expect(resolveReportLang(null, null, "he-IL")).toBe("he");
  });
});

describe("caveman copy", () => {
  it("maps scores onto warm mood faces", () => {
    expect(moodFromScore(90, "he")).toMatchObject({ face: "😍", line: "סוכנים מתים עלייך" });
    expect(moodFromScore(70, "en").face).toBe("🙂");
    expect(moodFromScore(50, "he").face).toBe("😬");
    expect(moodFromScore(20, "en").line).toBe("They cannot get in");
  });

  it("keeps the visible caveman story free of technical jargon", () => {
    const scan = {
      id: "scan",
      url: "https://example.com/",
      locked: false,
      status: "ok" as const,
      error: null,
      overallScore: 72,
      subScores: { access: 80, readability: 70, metadata: 60, discovery: 50, policy: 70 },
      agents: [{ id: "chatgpt-user", name: "ChatGPT-User", status: "Works" as const, summary: "ok" }],
      actionability: { formCount: 1, inputCount: 2, submitCount: 1, mailto: [], tel: [], summary: "A contact form is present." },
    };
    const blob = cavemanVisibleBlob(scan, "he");
    expect(blob).not.toMatch(CAVEMAN_JARGON);
    expect(buildCavemanStory(scan, "he")).toHaveLength(5);
  });
});

describe("who visited you", () => {
  it("builds a card for each leading agent from real probe outcomes", () => {
    const report = buildVisitorReport({
      httpStatus: 200,
      challenge: false,
      probes: {
        "chatgpt-user": probe("chatgpt-user", "ChatGPT-User", 200, true),
        "claude-user": probe("claude-user", "Claude-User", 403, false),
        "perplexity-user": probe("perplexity-user", "Perplexity-User", 200, true),
        "google-agent": probe("google-agent", "Google-Agent", 200, false),
        "meta-externalfetcher": probe("meta-externalfetcher", "Meta-ExternalFetcher", 200, true),
      },
      robots: {
        "Google-Extended": { allowed: true, matchedRule: null, crawlDelay: null, group: "none", userAgent: "Google-Extended" },
      },
      includeTech: true,
      lang: "he",
    });

    const names = report.cards.filter((card) => card.group === "leading").map((card) => card.name);
    expect(names).toEqual(["ChatGPT", "Claude", "Gemini", "Perplexity", "Grok", "Muse", "Dots", "Instinct"]);
    expect(report.cards.find((card) => card.id === "chatgpt")?.sentence).toBe("צ'אט GPT נכנס ומצא הכל");
    expect(report.cards.find((card) => card.id === "claude")?.face).toBe("🚫");
    expect(report.cards.find((card) => card.id === "grok")?.identityNote).toMatch(/פרופיל דפדפן רגיל/);
    expect(report.cards.find((card) => card.id === "muse")?.identityNote).toMatch(/המנוע של Meta/);
    expect(report.cards.find((card) => card.id === "chatgpt")?.tech?.userAgentSent).toContain("ChatGPT-User");
    expect(report.cards.some((card) => card.group === "also" && card.id === "gptbot")).toBe(true);
  });

  it("never invents a live user-agent for undocumented agents", () => {
    const invented = LIVE_UA_PROBES.filter((item) => /grok|grokbot|xai-bot|hatchfeed|instinct|dots/i.test(`${item.name} ${item.userAgent}`));
    expect(invented).toEqual([]);
    expect(LIVE_UA_PROBES.find((item) => item.id === "claudebot")?.userAgent).toBe("ClaudeBot");
    expect(LIVE_UA_PROBES.find((item) => item.id === "chatgpt-user")?.source).toContain("openai.com");
  });
});

function probe(id: string, name: string, status: number, matchesBaseline: boolean) {
  return {
    id,
    name,
    role: "user" as const,
    userAgent: name,
    declaredPolicy: "Allowed" as const,
    observedHttp: {
      status,
      blocked: status >= 400,
      challenge: false,
      bytes: 100,
      matchesBaseline,
    },
    enforcementGap: false,
  };
}
