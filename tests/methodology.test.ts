import { describe, expect, it } from "vitest";
import { CAVEMAN_JARGON, cavemanVisibleBlob } from "@/lib/caveman-report";
import { buildCopyItBrief } from "@/lib/executive-report";
import { CHALLENGE_HTTP_STATUSES } from "@/lib/html";
import { buildMethodology, cavemanHowWeTested, methodologyText } from "@/lib/methodology";
import { robotsTokensEvaluated } from "@/lib/robots-tokens";
import { ACTION_WEIGHTS, READINESS_BLEND } from "@/lib/readiness";
import { SCORE_WEIGHTS } from "@/lib/score-weights";
import { MOBILE_SAFARI_UA as MOBILE_UA } from "@/lib/browser-profile";
import { BROWSER_USER_AGENT, LIVE_UA_PROBES } from "@/lib/ua-identities";
import type { ScanRecord } from "@/lib/types";

describe("how we tested panels", () => {
  it("keeps the caveman panel jargon-free and honest about emulation", () => {
    const panel = cavemanHowWeTested("he");
    const blob = [panel.title, ...panel.lines].join("\n");
    expect(panel.title).toBe("איך בדקנו? 🔍");
    expect(blob).toContain("התחפשנו לסוכנים");
    expect(blob).toContain("ל-ChatGPT, לקלוד ולפרפלקסיטי דפקנו בדלת בשם הרשמי שלהם");
    expect(blob).toContain("ג'מיני ומיוז נבדקו דרך השליח הרשמי של גוגל ושל מטא");
    expect(blob).toContain("גרוק, דוטס ואינסטינקט נכנסים כמו לקוח רגיל");
    expect(blob).toContain("תוכיח שאתה לא רובוט");
    expect(blob).toContain("אנחנו לא באמת ChatGPT או מיוז");
    expect(blob).not.toMatch(CAVEMAN_JARGON);
    expect(blob).not.toContain("בדיוק בשם שלהם");
    expect(blob).not.toContain("סוגר אצלך עסקה");
  });

  it("includes the caveman panel in the jargon-checked visible copy", () => {
    const scan = {
      id: "scan",
      url: "https://example.com/",
      locked: false,
      status: "ok" as const,
      error: null,
      overallScore: 72,
      subScores: { access: 80, readability: 70, metadata: 60, discovery: 50, policy: 70 },
      agents: [{ id: "chatgpt-user", name: "ChatGPT-User", status: "Works" as const, summary: "ok" }],
    };
    const blob = cavemanVisibleBlob(scan, "he");
    expect(blob).toContain("איך בדקנו? 🔍");
    expect(blob).not.toMatch(CAVEMAN_JARGON);
    expect(cavemanVisibleBlob(scan, "en")).toContain("How did we check? 🔍");
    expect(cavemanVisibleBlob(scan, "en")).not.toMatch(CAVEMAN_JARGON);
  });

  it("builds the technical panel from live probe config and score weights", () => {
    const panel = buildMethodology("he");
    const text = methodologyText("he");
    expect(panel.title).toContain("איך בדקנו (טכני)");
    for (const probe of LIVE_UA_PROBES) {
      expect(text).toContain(probe.userAgent);
    }
    expect(text).toContain(BROWSER_USER_AGENT);
    expect(text).toContain("Accept-Language");
    expect(text).toContain("Google-Extended");
    expect(text).toContain("robots.txt בלבד");
    expect(robotsTokensEvaluated()).toContain("Google-Extended");
    expect(LIVE_UA_PROBES.some((probe) => probe.robotsToken === "Google-Extended")).toBe(false);
    expect(text).toContain("Grok");
    expect(text).toContain("Dots");
    expect(text).toContain("Instinct");
    expect(text).toContain("800×600");
    expect(text).toContain(String(CHALLENGE_HTTP_STATUSES[1]));
    expect(text).toContain("cf-mitigated");
    expect(text).toContain("shopify, datadome, human, imperva, cloudflare, akamai, fastly, aws");
    expect(text).toContain("85%");
    expect(text).toContain("90%");
    expect(text).toContain(`${Math.round(SCORE_WEIGHTS.access * 100)}%`);
    expect(text).toContain(`${Math.round(ACTION_WEIGHTS.structured * 100)}%`);
    expect(text).toContain(`${Math.round(READINESS_BLEND.getIn * 100)}%`);
    expect(text).toContain("Product");
    expect(text).toContain("Offer");
    expect(text).toContain("PriceSpecification");
    expect(text).toContain("cart");
    expect(text).toContain("checkout");
    expect(text).toContain("JavaScript");
    expect(text).toContain(MOBILE_UA);
    expect(text).toContain("Web Bot Auth");
    expect(text).toContain("נקודת זמן");
    expect(text).toContain("IP");
    expect(panel.sections.map((section) => section.id)).toEqual([
      "identities",
      "robots",
      "blocks",
      "parity",
      "scores",
      "limits",
    ]);
  });

  it("adds the technical methodology to the IT brief", () => {
    const scan = {
      id: "scan",
      url: "https://dealer.example/",
      createdAt: "2026-12-23T00:00:00.000Z",
      latencyMs: 10,
      status: "ok",
      error: null,
      overallScore: 70,
      getInScore: 80,
      actionScore: 40,
      subScores: { access: 80, readability: 70, metadata: 60, discovery: 50, policy: 70 },
      highlights: [],
      agents: [],
    } as unknown as ScanRecord;
    const brief = buildCopyItBrief(scan);
    expect(brief).toContain("Methodology / How we tested");
    expect(brief).toContain(LIVE_UA_PROBES[0]?.userAgent ?? "");
    expect(brief).toContain("Web Bot Auth");
  });
});
