import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getMe } from "@/app/api/auth/me/route";
import { GET as getScan, POST as postScanToken } from "@/app/api/scan/[id]/route";
import { POST as postScan } from "@/app/api/scan/route";
import { resetRateLimitForTests } from "@/lib/rate-limit";
import { resetScanLogsForTests } from "@/lib/scan-log-store";
import { loadScanForView } from "@/lib/scan-view-load";
import { openScan, sealScan, sealUncompressedScanForTests } from "@/lib/scan-token";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session-cookie";
import { resetStoreForTests } from "@/lib/store";
import type { ScanRecord } from "@/lib/types";

vi.mock("@/lib/analyzer", () => ({
  analyzeUrl: vi.fn(async (url: string) => largeScan(url, "scan-unlock-1")),
}));

function sessionHeaders(): HeadersInit {
  const token = createSessionToken({
    email: "ada@example.com",
    name: "Ada",
    picture: null,
    sub: "google-sub-1",
  });
  return { cookie: `${SESSION_COOKIE}=${token}` };
}

function largeScan(url: string, id: string): ScanRecord {
  return {
    id,
    url,
    createdAt: new Date().toISOString(),
    latencyMs: 42,
    status: "ok",
    error: null,
    overallScore: 81,
    subScores: { access: 90, readability: 80, metadata: 70, discovery: 40, policy: 85 },
    highlights: Array.from({ length: 80 }, (_, index) => `Highlight ${index} ${"agent-ready ".repeat(40)}`),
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
        recommendations: ["Keep the homepage reachable."],
        robots: null,
      },
    ],
    signals: null,
    requesterIp: "1.1.1.1",
  };
}

describe("signed-in scan unlock", () => {
  beforeEach(async () => {
    resetRateLimitForTests();
    await resetStoreForTests();
    await resetScanLogsForTests();
  });

  it("returns an unlocked scan immediately when the caller is already signed in", async () => {
    const response = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost", ...sessionHeaders() },
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { locked: boolean; scanToken: string; agents: Array<{ recommendations?: string[] }> };
    expect(payload.locked).toBe(false);
    expect(payload.scanToken.startsWith("v2.")).toBe(true);
    expect(payload.agents[0]?.recommendations).toEqual(["Keep the homepage reachable."]);
  });

  it("unlocks a large scan token after the 32 KB cap and sets no-store", async () => {
    const scan = largeScan("https://example.com", "scan-large-1");
    const uncompressed = JSON.stringify(scan);
    expect(uncompressed.length).toBeGreaterThan(32 * 1024);
    const scanToken = sealScan(scan);
    const legacyToken = sealUncompressedScanForTests(scan);
    expect(openScan(scanToken)?.id).toBe("scan-large-1");
    expect(JSON.stringify({ scanToken: legacyToken }).length).toBeGreaterThan(32 * 1024);
    expect(JSON.stringify({ scanToken }).length).toBeLessThan(256 * 1024);
    expect(JSON.stringify({ scanToken: legacyToken }).length).toBeLessThan(256 * 1024);

    await resetStoreForTests();
    await resetScanLogsForTests();

    const missing = await getScan(new Request("http://localhost/api/scan/scan-large-1", { headers: sessionHeaders() }), {
      params: Promise.resolve({ id: "scan-large-1" }),
    });
    expect(missing.status).toBe(404);
    expect(missing.headers.get("Cache-Control")).toBe("no-store, private");

    const unlocked = await postScanToken(
      new Request("http://localhost/api/scan/scan-large-1", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost",
          ...sessionHeaders(),
        },
        body: JSON.stringify({ scanToken: legacyToken }),
      }),
      { params: Promise.resolve({ id: "scan-large-1" }) },
    );
    expect(unlocked.status).toBe(200);
    expect(unlocked.headers.get("Cache-Control")).toBe("no-store, private");
    const body = (await unlocked.json()) as { locked: boolean; id: string };
    expect(body.locked).toBe(false);
    expect(body.id).toBe("scan-large-1");

    const me = await getMe(new Request("http://localhost/api/auth/me", { headers: sessionHeaders() }));
    expect(me.headers.get("Cache-Control")).toBe("no-store, private");
    const meBody = (await me.json()) as { user: { email: string } | null };
    expect(meBody.user?.email).toBe("ada@example.com");
  });

  it("recovers an authenticated stale token into an unlocked report", async () => {
    const teaser = {
      id: "stale-scan",
      url: "https://example.com",
      createdAt: new Date().toISOString(),
      latencyMs: 10,
      status: "ok" as const,
      error: null,
      overallScore: 40,
      subScores: { access: 40, readability: 40, metadata: 40, discovery: 40, policy: 40 },
      highlights: [],
      agents: [],
      locked: true as const,
    };

    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/scan/stale-scan" && (!init?.method || init.method === "GET")) {
        return Response.json({ error: "Scan not found." }, { status: 404 });
      }
      if (url === "/api/scan/stale-scan" && init?.method === "POST") {
        return Response.json({ error: "Request body is too large." }, { status: 413 });
      }
      if (url === "/api/scan" && init?.method === "POST") {
        return Response.json({
          ...largeScan("https://example.com", "fresh-scan"),
          locked: false,
          scanToken: "v2.fresh",
        });
      }
      throw new Error(`unexpected fetch ${url}`);
    }) as unknown as typeof fetch;

    const result = await loadScanForView({
      id: "stale-scan",
      authenticated: true,
      urlParam: "https://example.com",
      cached: { id: "stale-scan", scanToken: "v1.stale", teaser },
      fetchImpl,
    });

    expect(result.type).toBe("recovered");
    if (result.type !== "recovered") throw new Error("expected recovery");
    expect(result.payload.locked).toBe(false);
    expect(result.id).toBe("fresh-scan");
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/scan",
      expect.objectContaining({ method: "POST", credentials: "same-origin", cache: "no-store" }),
    );
  });
});
