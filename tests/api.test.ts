import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitForTests } from "@/lib/rate-limit";
import { resetScanLogsForTests } from "@/lib/scan-log-store";
import { resetStoreForTests, saveScan } from "@/lib/store";
import type { ScanRecord } from "@/lib/types";

vi.mock("@/lib/analyzer", () => ({
  analyzeUrl: vi.fn(async (url: string) => fakeScan(url)),
}));

vi.mock("@/lib/e2e", () => ({
  runE2EFlow: vi.fn(async (input: { url: string; flowId: string; userId: string; userEmail: string | null; scanId: string | null }) => ({
    id: "e2e-test-1",
    url: input.url,
    flowId: input.flowId,
    goal: null,
    createdAt: new Date().toISOString(),
    latencyMs: 10,
    status: "ok",
    verdict: "Works",
    summary: "Reached the target page.",
    error: null,
    steps: [],
    userId: input.userId,
    userEmail: input.userEmail,
    scanId: input.scanId,
  })),
}));

import { GET as getAdmin } from "@/app/api/admin/overview/route";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session-cookie";
import { POST as postE2E } from "@/app/api/e2e/route";
import { GET as getScan, POST as postScanToken } from "@/app/api/scan/[id]/route";
import { POST as postScan } from "@/app/api/scan/route";

function sessionHeaders(): HeadersInit {
  const token = createSessionToken({
    email: "demo@agentx.local",
    name: "Demo User",
    picture: null,
    sub: "demo-user",
  });
  return { cookie: `${SESSION_COOKIE}=${token}` };
}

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
    await resetScanLogsForTests();
  });

  it("rejects a missing URL and SSRF targets", async () => {
    const missing = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
        body: JSON.stringify({}),
      }),
    );
    expect(missing.status).toBe(400);

    const loopback = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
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
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { id: string; locked: boolean; overallScore: number; scanToken: string };
    expect(payload.locked).toBe(true);
    expect(payload.overallScore).toBe(81);
    expect(payload.scanToken).toMatch(/^v1\./);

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
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
        body: JSON.stringify({ scanId: "scan-test-1", flowId: "pricing" }),
      }),
    );
    expect(e2e.status).toBe(401);

    const admin = await getAdmin(new Request("http://localhost/api/admin/overview"));
    expect(admin.status).toBe(401);

    const full = await getScan(new Request("http://localhost/api/scan/scan-test-1", { headers: sessionHeaders() }), {
      params: Promise.resolve({ id: "scan-test-1" }),
    });
    const fullBody = (await full.json()) as { locked: boolean; agents: Array<{ recommendations: string[] }> };
    expect(fullBody.locked).toBe(false);
    expect(fullBody.agents[0]?.recommendations).toEqual([]);
  });

  it("recovers a scan from the encrypted token when the server store is empty", async () => {
    const created = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );
    const payload = (await created.json()) as { id: string; scanToken: string };
    await resetStoreForTests();
    await resetScanLogsForTests();

    const missing = await getScan(new Request("http://localhost/api/scan/scan-test-1"), {
      params: Promise.resolve({ id: "scan-test-1" }),
    });
    expect(missing.status).toBe(404);

    const recoveredByRescan = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );
    expect(recoveredByRescan.status).toBe(200);
    const rescanned = (await recoveredByRescan.json()) as { id: string; url: string; locked: boolean };
    expect(rescanned.url).toContain("example.com");
    expect(rescanned.locked).toBe(true);

    const recovered = await postScanToken(
      new Request("http://localhost/api/scan/scan-test-1", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
        body: JSON.stringify({ scanToken: payload.scanToken }),
      }),
      { params: Promise.resolve({ id: "scan-test-1" }) },
    );
    expect(recovered.status).toBe(200);
    const teaser = (await recovered.json()) as { locked: boolean; overallScore: number };
    expect(teaser.locked).toBe(true);
    expect(teaser.overallScore).toBe(81);

    const unlocked = await postScanToken(
      new Request("http://localhost/api/scan/scan-test-1", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost", ...sessionHeaders() },
        body: JSON.stringify({ scanToken: payload.scanToken }),
      }),
      { params: Promise.resolve({ id: "scan-test-1" }) },
    );
    const full = (await unlocked.json()) as { locked: boolean; agents: Array<{ recommendations: string[] }> };
    expect(full.locked).toBe(false);
    expect(full.agents[0]?.recommendations).toEqual([]);
  });

  it("runs E2E from the client URL when the scan is missing from the store", async () => {
    const response = await postE2E(
      new Request("http://localhost/api/e2e", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost", ...sessionHeaders() },
        body: JSON.stringify({
          scanId: "missing-scan",
          url: "https://example.com",
          flowId: "pricing",
        }),
      }),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { url: string; scanId: string };
    expect(payload.url).toBe("https://example.com");
    expect(payload.scanId).toBe("missing-scan");
  });
});
