import { beforeEach, describe, expect, it } from "vitest";
import {
  getAnalysisForUser,
  getOrCreateSite,
  listSitesForUser,
  resetAccountsForTests,
  saveOwnedScan,
} from "@/lib/account-store";
import { processLogUpload } from "@/lib/cdn-logs/process";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ScanRecord } from "@/lib/types";

function fakeScan(id: string, url: string): ScanRecord {
  return {
    id,
    url,
    createdAt: "2026-12-23T19:45:53.988Z",
    latencyMs: 10,
    status: "ok",
    error: null,
    overallScore: 70,
    subScores: { access: 70, readability: 70, metadata: 70, discovery: 70, policy: 70 },
    highlights: [],
    agents: [
      {
        id: "claudebot",
        name: "ClaudeBot",
        vendor: "Anthropic",
        userAgents: ["ClaudeBot"],
        status: "Partial",
        summary: "blocked",
        works: [],
        fails: [],
        blockedAt: null,
        recommendations: [],
        robots: null,
        observedHttp: { status: 403, blocked: true, challenge: false, bytes: 10, matchesBaseline: false },
      },
    ],
    signals: null,
    requesterIp: "203.0.113.1",
  };
}

describe("account store ownership", () => {
  beforeEach(async () => {
    await resetAccountsForTests();
  });

  it("keeps sites and analyses private to the owner", async () => {
    await saveOwnedScan(fakeScan("scan-1", "https://saloona.co.il/"), "user-a");
    const site = await getOrCreateSite("user-a", "saloona.co.il");
    const uploaded = await processLogUpload({
      ownerId: "user-a",
      domain: "saloona.co.il",
      filename: "logs.csv",
      bytes: readFileSync(path.join(process.cwd(), "tests", "fixtures", "saloona-logs.csv")),
    });
    expect(uploaded.ok).toBe(true);
    if (!uploaded.ok) return;
    expect(await listSitesForUser("user-b")).toEqual([]);
    expect(await getAnalysisForUser(uploaded.analysis.id, "user-b")).toBeNull();
    expect(await getAnalysisForUser(uploaded.analysis.id, "user-a")).not.toBeNull();
    expect(site.domain).toBe("saloona.co.il");
    const saved = await getAnalysisForUser(uploaded.analysis.id, "user-a");
    expect(saved?.comparison?.agents.find((agent) => agent.agentId === "claudebot")?.verdict).toBe("match");
  });
});
