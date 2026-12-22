import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitForTests } from "@/lib/rate-limit";
import { resetStoreForTests, saveScan } from "@/lib/store";
import type { ScanRecord } from "@/lib/types";

vi.mock("@/auth", () => ({
  auth: vi.fn(async () => null),
}));

vi.mock("@/lib/analyzer", () => ({
  analyzeUrl: vi.fn(async (url: string) => fakeScan(url)),
}));

import { auth } from "@/auth";
import { GET as getAdmin } from "@/app/api/admin/overview/route";
import { POST as postE2E } from "@/app/api/e2e/route";
import { GET as getScan } from "@/app/api/scan/[id]/route";
import { POST as postScan } from "@/app/api/scan/route";

function fakeScan(url: string): ScanRecord {
  return {
    id: "scan-test-1",
    url,
    createdAt: new Date().toISOString(),
    latencyMs: 42,
    status: "ok",
    error: null,
    overallScore: 81,
    subScores: { access: 90, readability: 80, metadata: 70, discovery: 40, policy: 85 },
    highlights: ["Overall agent readiness is 81/100."],
    agents: [
      {
        id: "gptbot",
        name: "GPTBot",
        vendor: "OpenAI",
        userAgents: ["GPTBot"],
        status: "Works",
        summary: "GPTBot can likely access the page.",
        works: ["Homepage responded with HTTP 200."],
        fails: [],
        blockedAt: null,
        recommendations: [],
        robots: null,
      },
    ],
    signals: null,
    requesterIp: "1.1.1.1",
  };
}

describe("API endpoints", () => {
  beforeEach(async () => {
    resetRateLimitForTests();
    await resetStoreForTests();
    vi.mocked(auth).mockResolvedValue(null as never);
  });

  it("rejects a missing URL and SSRF targets", async () => {
    const missing = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(missing.status).toBe(400);

    const loopback = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "http://127.0.0.1" }),
      }),
    );
    expect(loopback.status).toBe(400);
    const payload = (await loopback.json()) as { error: string };
    expect(payload.error).toMatch(/blocked|not allowed|Private/i);
  });

  it("returns a locked teaser for a successful public scan", async () => {
    const response = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { id: string; locked: boolean; overallScore: number };
    expect(payload.locked).toBe(true);
    expect(payload.overallScore).toBe(81);

    const teaser = await getScan(new Request("http://localhost/api/scan/scan-test-1"), {
      params: Promise.resolve({ id: "scan-test-1" }),
    });
    const teaserBody = (await teaser.json()) as { locked: boolean; agents: Array<Record<string, unknown>> };
    expect(teaserBody.locked).toBe(true);
    expect(teaserBody.agents[0]).not.toHaveProperty("recommendations");
  });

  it("requires auth for E2E and admin, and unlocks the full scan after sign-in", async () => {
    await saveScan(fakeScan("https://example.com"));

    const e2e = await postE2E(
      new Request("http://localhost/api/e2e", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scanId: "scan-test-1", flowId: "pricing" }),
      }),
    );
    expect(e2e.status).toBe(401);

    const admin = await getAdmin();
    expect(admin.status).toBe(401);

    vi.mocked(auth).mockResolvedValue({
      user: { id: "demo-user", email: "demo@agent-readiness.local", name: "Demo User" },
      expires: new Date(Date.now() + 60_000).toISOString(),
    } as never);

    const full = await getScan(new Request("http://localhost/api/scan/scan-test-1"), {
      params: Promise.resolve({ id: "scan-test-1" }),
    });
    const fullBody = (await full.json()) as { locked: boolean; agents: Array<{ recommendations: string[] }> };
    expect(fullBody.locked).toBe(false);
    expect(fullBody.agents[0]?.recommendations).toEqual([]);
  });
});
