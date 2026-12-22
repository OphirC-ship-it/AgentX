import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postScan } from "@/app/api/scan/route";
import { POST as postMission } from "@/app/api/scan/[id]/mission/route";
import { GET as getLogs } from "@/app/api/logs/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import nextConfig from "@/next.config";
import { csvSafeCell, SECURITY_HEADERS } from "@/lib/http-security";
import { safeReturnTo } from "@/lib/oauth";
import { resetRateLimitForTests } from "@/lib/rate-limit";
import { scanLogsToCsv, type ScanLogEntry } from "@/lib/scan-log";
import { appendScanLog, resetScanLogsForTests } from "@/lib/scan-log-store";
import { openScan, sealScan } from "@/lib/scan-token";
import { createSessionToken, readSessionToken, SESSION_COOKIE } from "@/lib/session-cookie";
import { authSecret } from "@/lib/signed-token";
import { assertSafeUrl, isPrivateIp, normalizeTargetUrl, SsrfError } from "@/lib/ssrf";
import { resetStoreForTests } from "@/lib/store";
import type { ScanRecord } from "@/lib/types";

vi.mock("@/lib/analyzer", () => ({
  analyzeUrl: vi.fn(async (url: string) => fakeScan(url)),
}));

function fakeScan(url: string): ScanRecord {
  return {
    id: "scan-sec-1",
    url,
    createdAt: new Date().toISOString(),
    latencyMs: 12,
    status: "ok",
    error: null,
    overallScore: 70,
    subScores: { access: 70, readability: 70, metadata: 70, discovery: 70, policy: 70 },
    highlights: ["Overall agent readiness is 70/100."],
    agents: [],
    signals: null,
    requesterIp: "1.1.1.1",
  };
}

function scanRequest(body: unknown, headers: HeadersInit = {}) {
  return new Request("http://localhost/api/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost", ...headers },
    body: JSON.stringify(body),
  });
}

describe("security hardening", () => {
  beforeEach(async () => {
    resetRateLimitForTests();
    await resetStoreForTests();
    await resetScanLogsForTests();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("blocks private, metadata, IPv6, mapped, and non-http targets", async () => {
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("10.1.2.3")).toBe(true);
    expect(isPrivateIp("192.168.0.9")).toBe(true);
    expect(isPrivateIp("172.16.9.9")).toBe(true);
    expect(isPrivateIp("169.254.169.254")).toBe(true);
    expect(isPrivateIp("100.64.0.1")).toBe(true);
    expect(isPrivateIp("0.0.0.0")).toBe(true);
    expect(isPrivateIp("::1")).toBe(true);
    expect(isPrivateIp("fc00::1")).toBe(true);
    expect(isPrivateIp("fe80::1")).toBe(true);
    expect(isPrivateIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateIp("::ffff:169.254.169.254")).toBe(true);
    expect(isPrivateIp("0:0:0:0:0:ffff:7f00:1")).toBe(true);
    expect(isPrivateIp("::ffff:0:7f00:1")).toBe(true);
    expect(isPrivateIp("64:ff9b::7f00:1")).toBe(true);
    expect(isPrivateIp("64:ff9b::a9fe:a9fe")).toBe(true);
    expect(isPrivateIp("::7f00:1")).toBe(true);
    expect(isPrivateIp("2002:7f00:1::")).toBe(true);
    expect(isPrivateIp("8.8.8.8")).toBe(false);
    expect(isPrivateIp("2001:4860:4860::8888")).toBe(false);
    expect(() => normalizeTargetUrl("file:///etc/passwd")).toThrow(SsrfError);
    expect(() => normalizeTargetUrl("javascript:alert(1)")).toThrow(SsrfError);
    expect(() => normalizeTargetUrl("http://[::1]/")).toThrow(SsrfError);
    expect(() => normalizeTargetUrl("http://[::ffff:127.0.0.1]/")).toThrow(SsrfError);
    expect(() => normalizeTargetUrl("http://[::ffff:169.254.169.254]/")).toThrow(SsrfError);
    expect(() => normalizeTargetUrl("http://[::ffff:0:127.0.0.1]/")).toThrow(SsrfError);
    expect(() => normalizeTargetUrl("http://[64:ff9b::127.0.0.1]/")).toThrow(SsrfError);
    await expect(assertSafeUrl("http://169.254.169.254/latest/meta-data")).rejects.toBeInstanceOf(SsrfError);
    await expect(assertSafeUrl("http://127.0.0.1/redirect-target")).rejects.toBeInstanceOf(SsrfError);
    await expect(assertSafeUrl(new URL("http://169.254.169.254/latest/meta-data", "https://example.com"))).rejects.toBeInstanceOf(
      SsrfError,
    );
  });

  it("neutralizes CSV formula injection", () => {
    expect(csvSafeCell("=CMD|'/c calc'!A0")).toBe("'=CMD|'/c calc'!A0");
    expect(csvSafeCell("+1+1")).toBe("'+1+1");
    expect(csvSafeCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvSafeCell("-2+3")).toBe("'-2+3");
    expect(csvSafeCell("\t=1+1")).toBe("'\t=1+1");
    expect(csvSafeCell("\r=1+1")).toBe(`"'\r=1+1"`);
    const csv = scanLogsToCsv([
      {
        id: "1",
        createdAt: "2026-12-22T00:00:00.000Z",
        targetUrl: "=1+1",
        hostname: "example.com",
        status: "completed",
        errorMessage: null,
        durationMs: 1,
        score: 10,
        grade: "F",
        cloudflareDetected: false,
        botPreferenceSync: false,
        policies: { search: null, training: null, agents: null },
        personalAgents: {
          "Claude Duet": null,
          dots: null,
          "Gemini Tasks": null,
          Muse: null,
          Instinct: null,
        },
        result: null,
        scanToken: null,
        userEmail: null,
      } satisfies ScanLogEntry,
    ]);
    expect(csv).toContain("'=1+1");
  });

  it("rejects open-redirect bypasses", () => {
    expect(safeReturnTo("//evil.com")).toBe("/");
    expect(safeReturnTo("/\\evil.com")).toBe("/");
    expect(safeReturnTo("https://evil.com")).toBe("/");
    expect(safeReturnTo("/%2f%2fevil.com")).toBe("/");
    expect(safeReturnTo("/scan/ok")).toBe("/scan/ok");
    expect(safeReturnTo("/\u0000/evil")).toBe("/");
  });

  it("rejects tampered session and scan tokens", () => {
    const session = createSessionToken({
      email: "ada@example.com",
      name: "Ada",
      picture: null,
      sub: "sub-1",
    });
    expect(readSessionToken(`${session}x`)).toBeNull();
    expect(readSessionToken(session.slice(0, -2) + "zz")).toBeNull();
    const token = sealScan(fakeScan("https://example.com"));
    expect(openScan(token)?.id).toBe("scan-sec-1");
    expect(openScan(`${token}tamper`)).toBeNull();
  });

  it("enforces scan rate limits, CSRF, and oversized payloads", async () => {
    const previousLimit = process.env.SCAN_RATE_LIMIT_PER_MIN;
    process.env.SCAN_RATE_LIMIT_PER_MIN = "1";
    const first = await postScan(scanRequest({ url: "https://example.com" }));
    expect(first.status).toBe(200);
    const second = await postScan(scanRequest({ url: "https://example.com" }));
    expect(second.status).toBe(429);
    expect(second.headers.get("Retry-After")).toBe("60");
    process.env.SCAN_RATE_LIMIT_PER_MIN = previousLimit;

    resetRateLimitForTests();
    const csrf = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );
    expect(csrf.status).toBe(403);

    const huge = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
        body: JSON.stringify({ url: `https://example.com/${"a".repeat(40_000)}` }),
      }),
    );
    expect(huge.status).toBe(413);
    expect(((await huge.json()) as { error: string }).error).toMatch(/too large/i);

    const crossLogout = await logout(
      new Request("http://localhost/api/auth/logout", {
        method: "POST",
        headers: { Origin: "https://evil.example" },
      }),
    );
    expect(crossLogout.status).toBe(403);
  });

  it("hides emails and scan tokens from unauthenticated log views", async () => {
    const created = await postScan(scanRequest({ url: "https://example.com" }));
    expect(created.status).toBe(200);
    const listed = await getLogs(new Request("http://localhost/api/logs?limit=10"));
    const body = (await listed.json()) as { logs: Array<{ scanToken: string | null; userEmail: string | null }> };
    expect(body.logs[0]?.scanToken).toBeNull();
    expect(body.logs[0]?.userEmail).toBeNull();

    await appendScanLog({
      id: "scan-other-user",
      createdAt: new Date().toISOString(),
      targetUrl: "https://example.com",
      hostname: "example.com",
      status: "completed",
      errorMessage: null,
      durationMs: 1,
      score: 10,
      grade: "F",
      cloudflareDetected: false,
      botPreferenceSync: false,
      policies: { search: null, training: null, agents: null },
      personalAgents: {
        "Claude Duet": null,
        dots: null,
        "Gemini Tasks": null,
        Muse: null,
        Instinct: null,
      },
      result: null,
      scanToken: "v1.secret-token",
      userEmail: "victim@example.com",
    });
    const otherSession = createSessionToken({
      email: "ada@example.com",
      name: "Ada",
      picture: null,
      sub: "sub-1",
    });
    const signedListed = await getLogs(
      new Request("http://localhost/api/logs?limit=10", {
        headers: { cookie: `${SESSION_COOKIE}=${otherSession}` },
      }),
    );
    const signedBody = (await signedListed.json()) as {
      logs: Array<{ id: string; scanToken: string | null; userEmail: string | null }>;
    };
    const leaked = signedBody.logs.find((entry) => entry.id === "scan-other-user");
    expect(leaked?.scanToken).toBeNull();
    expect(leaked?.userEmail).toBeNull();
  });

  it("exposes the required security headers", async () => {
    const headers = await nextConfig.headers?.();
    const values = Object.fromEntries((headers?.[0]?.headers ?? SECURITY_HEADERS).map((item) => [item.key, item.value]));
    expect(values["Content-Security-Policy"]).toContain("object-src 'none'");
    expect(values["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(values["Content-Security-Policy"]).toContain("form-action 'self' https://accounts.google.com");
    expect(values["Strict-Transport-Security"]).toContain("max-age=63072000");
    expect(values["X-Content-Type-Options"]).toBe("nosniff");
    expect(values["X-Frame-Options"]).toBe("DENY");
    expect(values["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(values["Permissions-Policy"]).toContain("camera=()");
  });

  it("fails closed when AUTH_SECRET is missing in production", () => {
    const previous = process.env.AUTH_SECRET;
    const previousEnv = process.env.NODE_ENV;
    delete process.env.AUTH_SECRET;
    vi.stubEnv("NODE_ENV", "production");
    expect(() => authSecret()).toThrow(/AUTH_SECRET/);
    process.env.AUTH_SECRET = previous;
    vi.stubEnv("NODE_ENV", previousEnv || "test");
  });

  it("rejects oversized mission prompts", async () => {
    const response = await postMission(
      new Request("http://localhost/api/scan/scan-sec-1/mission", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
        body: JSON.stringify({ prompt: "x".repeat(301), url: "https://example.com" }),
      }),
      { params: Promise.resolve({ id: "scan-sec-1" }) },
    );
    expect(response.status).toBe(400);
  });
});
