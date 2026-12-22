import { describe, expect, it } from "vitest";
import {
  explainAssistant,
  explainCapability,
  explainE2E,
  explainJourneyStep,
  explainMission,
  explainOverall,
  explainPillar,
  explainTicket,
} from "@/lib/check-explainers";
import { scoreFromE2E, scoreFromStepStatus, tierFromScore } from "@/lib/result-score";
import type { AuditPillar, JourneyStep } from "@/lib/types";

describe("unified Good/Fair/Poor scoring", () => {
  it("maps numeric scores onto the three verdict tiers", () => {
    expect(tierFromScore(94)).toBe("Good");
    expect(tierFromScore(75)).toBe("Good");
    expect(tierFromScore(68)).toBe("Fair");
    expect(tierFromScore(50)).toBe("Fair");
    expect(tierFromScore(30)).toBe("Poor");
  });

  it("scores E2E and mission steps from real outcomes", () => {
    expect(scoreFromE2E([{ status: "Passed" }, { status: "Passed" }], "achievable")).toBe(100);
    expect(scoreFromE2E([{ status: "Passed" }, { status: "Failed" }], "broken")).toBe(50);
    expect(scoreFromStepStatus("Passed")).toBeGreaterThanOrEqual(75);
    expect(scoreFromStepStatus("Failed")).toBeLessThan(50);
  });
});

describe("plain-human check explainers", () => {
  const pillar: AuditPillar = {
    id: "infrastructure",
    label: "Infrastructure & secure connection",
    tested: "Checked the public homepage connection and response time.",
    found: "The homepage answered.",
    status: "Verified",
  };

  const step: JourneyStep = {
    index: 1,
    label: "Homepage",
    url: "https://example.com/",
    path: "/",
    status: 200,
    latencyMs: 80,
    title: "Home",
    textLength: 400,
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
  };

  it("gives every explainer tested, expected, why, found, tier, and score", () => {
    const cards = [
      explainOverall(94, "AI assistants can find, browse, and take action on your site."),
      explainPillar(pillar),
      explainCapability({
        id: "discovery",
        label: "Discovery",
        question: "Can AI find you?",
        status: "Strong",
        takeaway: "8 assistants",
        tone: "good",
        score: 94,
      }),
      explainJourneyStep(step, "The assistant could read this page and see a way forward."),
      explainAssistant({ id: "chatgpt", name: "ChatGPT", status: "Can browse" }),
      explainMission("The agent completed the mission.", "Find pricing"),
      explainE2E("The flow completed.", 94, "Live Session Engine"),
      explainTicket({
        id: "lead-form",
        title: "Add a public contact form",
        businessImpact: "Assistants cannot send a lead today.",
        bucket: "Fix This Week",
      }),
    ];

    for (const card of cards) {
      expect(card.tested.length).toBeGreaterThan(12);
      expect(card.expected.length).toBeGreaterThan(12);
      expect(card.why.length).toBeGreaterThan(12);
      expect(card.found.length).toBeGreaterThan(4);
      expect(["Good", "Fair", "Poor"]).toContain(card.tier);
      expect(card.score).toBeGreaterThanOrEqual(0);
      expect(card.score).toBeLessThanOrEqual(100);
      expect(card.tested).not.toMatch(/\b(HTTP|HTML|SSR|WAF|robots\.txt)\b/);
    }
  });
});
