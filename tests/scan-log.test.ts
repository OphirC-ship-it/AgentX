import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getLog } from "@/app/api/logs/[id]/route";
import { GET as getLogs } from "@/app/api/logs/route";
import { POST as postScan } from "@/app/api/scan/route";
import { resetRateLimitForTests } from "@/lib/rate-limit";
import { buildScanLogEntry, scanLogFromRecord } from "@/lib/scan-log";
import {
  appendScanLog,
  getScanLog,
  listScanLogs,
  resetScanLogsForTests,
  scanLogStorageMode,
} from "@/lib/scan-log-store";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session-cookie";
import { resetStoreForTests } from "@/lib/store";
import type { ScanRecord } from "@/lib/types";

vi.mock("@/lib/analyzer", () => ({
  analyzeUrl: vi.fn(async (url: string) => fakeScan(url)),
}));

function fakeScan(url: string): ScanRecord {
  return {
    id: "scan-log-1",
    url,
    createdAt: "2026-12-22T12:00:00.000Z",
    latencyMs: 42,
    status: "ok",
    error: null,
    overallScore: 81,
    subScores: { access: 90, readability: 80, metadata: 70, discovery: 40, policy: 85 },
    highlights: ["Overall agent readiness is 81/100."],
    agents: [],
    cloudflare: {
      detected: true,
      botPreferenceSync: true,
      contentSignal: { search: "yes", aiInput: "yes", aiTrain: "no", use: null, raw: "ai-train=no", source: "robots" },
      searchForAgents: {
        present: false,
        ready: false,
        advertised: false,
        status: 404,
        contentType: null,
        note: "missing",
      },
      categories: [
        { id: "search", name: "Search", description: "", policy: "Allowed", meaning: "", evidence: [], agents: [] },
        { id: "training", name: "Training", description: "", policy: "Blocked", meaning: "", evidence: [], agents: [] },
        { id: "agents", name: "Agents", description: "", policy: "Allowed", meaning: "", evidence: [], agents: [] },
      ],
      personalAgents: [
        { id: "claude-duet", name: "Claude Duet", vendor: "Anthropic", status: "Allowed", comingSoon: false, evidence: [], note: "" },
        { id: "dots", name: "dots", vendor: "OpenAI", status: "Partial", comingSoon: false, evidence: [], note: "" },
        { id: "gemini-tasks", name: "Gemini Tasks", vendor: "Google", status: "Allowed", comingSoon: false, evidence: [], note: "" },
        { id: "muse", name: "Muse", vendor: "Meta", status: "Unknown", comingSoon: false, evidence: [], note: "" },
        { id: "instinct", name: "Instinct", vendor: "Cloudflare", status: "Coming soon", comingSoon: true, evidence: [], note: "" },
      ],
      honestyNote: "",
    },
    signals: null,
    requesterIp: "1.1.1.1",
  };
}

describe("scan log store", () => {
  beforeEach(async () => {
    resetRateLimitForTests();
    await resetStoreForTests();
    await resetScanLogsForTests();
    delete process.env.BLOB_READ_WRITE_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.BLOB_READ_WRITE_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  it("appends newest-first file logs and reads them back by id", async () => {
    expect(scanLogStorageMode()).toBe("ephemeral-file");
    await appendScanLog(
      buildScanLogEntry({
        id: "older",
        createdAt: "2026-12-22T10:00:00.000Z",
        targetUrl: "https://older.example",
        status: "completed",
        durationMs: 10,
      }),
    );
    await appendScanLog(scanLogFromRecord(fakeScan("https://example.com"), "v1.token"));

    const logs = await listScanLogs();
    expect(logs.map((entry) => entry.id)).toEqual(["scan-log-1", "older"]);
    const stored = await getScanLog("scan-log-1");
    expect(stored?.hostname).toBe("example.com");
    expect(stored?.grade).toBe("B");
    expect(stored?.policies.training).toBe("Blocked");
    expect(stored?.personalAgents["Claude Duet"]).toBe("Allowed");
    expect(stored?.scanToken).toBe("v1.token");
    expect(stored?.result?.overallScore).toBe(81);
  });

  it("keeps only the 500 most recent entries", async () => {
    for (let index = 0; index < 502; index += 1) {
      await appendScanLog(
        buildScanLogEntry({
          id: `scan-${index}`,
          createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
          targetUrl: `https://site-${index}.example`,
          status: "completed",
          durationMs: 5,
        }),
      );
    }
    const logs = await listScanLogs();
    expect(logs).toHaveLength(500);
    expect(logs[0]?.id).toBe("scan-501");
    expect(logs.at(-1)?.id).toBe("scan-2");
  });

  it("persists logs in Upstash when Redis env vars are set", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://upstash.example";
    process.env.UPSTASH_REDIS_REST_TOKEN = "redis-token";
    const rows: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const command = JSON.parse(String(init?.body)) as [string, ...Array<string | number>];
        if (command[0] === "LPUSH") rows.unshift(String(command[2]));
        if (command[0] === "LTRIM") rows.splice(Number(command[3]) + 1);
        if (command[0] === "LRANGE") {
          return Response.json({ result: rows.slice(Number(command[2]), Number(command[3]) + 1) });
        }
        return Response.json({ result: "OK" });
      }),
    );

    expect(scanLogStorageMode()).toBe("upstash");
    await appendScanLog(scanLogFromRecord(fakeScan("https://example.com"), "v1.redis"));
    const logs = await listScanLogs();
    expect(logs[0]?.scanToken).toBe("v1.redis");
    expect(rows).toHaveLength(1);
  });
});

describe("scan log API", () => {
  beforeEach(async () => {
    resetRateLimitForTests();
    await resetStoreForTests();
    await resetScanLogsForTests();
  });

  it("logs successful and failed scans, then filters and exports them", async () => {
    const created = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );
    expect(created.status).toBe(200);
    const createdBody = (await created.json()) as { log: { id: string; scanToken: string; status: string } };
    expect(createdBody.log.status).toBe("completed");
    expect(createdBody.log.scanToken).toMatch(/^v2\./);

    const failed = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
        body: JSON.stringify({ url: "http://127.0.0.1" }),
      }),
    );
    expect(failed.status).toBe(400);

    const listed = await getLogs(new Request("http://localhost/api/logs?limit=10"));
    const listedBody = (await listed.json()) as {
      storageMode: string;
      logs: Array<{ id: string; status: string; result: unknown; targetUrl: string }>;
    };
    expect(listedBody.storageMode).toBe("ephemeral-file");
    expect(listedBody.logs).toHaveLength(2);
    expect(listedBody.logs[0]?.result).toBeNull();

    const filtered = await getLogs(new Request("http://localhost/api/logs?q=example.com&status=completed&includeResult=true"));
    const filteredBody = (await filtered.json()) as { logs: Array<{ targetUrl: string; result: { overallScore: number } | null }> };
    expect(filteredBody.logs).toHaveLength(1);
    expect(filteredBody.logs[0]?.result?.overallScore).toBe(81);

    const errors = await getLogs(new Request("http://localhost/api/logs?status=error"));
    const errorBody = (await errors.json()) as { logs: Array<{ status: string; targetUrl: string }> };
    expect(errorBody.logs).toHaveLength(1);
    expect(errorBody.logs[0]?.targetUrl).toContain("127.0.0.1");

    const csv = await getLogs(new Request("http://localhost/api/logs?format=csv"));
    expect(csv.headers.get("content-type")).toMatch(/text\/csv/);
    expect(csv.headers.get("content-disposition")).toMatch(/agentx-scan-logs\.csv/);
    const csvText = await csv.text();
    expect(csvText).toContain("targetUrl");
    expect(csvText).toContain("https://example.com");
    expect(csvText).toContain("Claude Duet");

    const json = await getLogs(new Request("http://localhost/api/logs?format=json&q=example.com"));
    expect(json.headers.get("content-disposition")).toMatch(/agentx-scan-logs\.json/);
    const jsonBody = (await json.json()) as { logs: Array<{ result: { id: string } | null }> };
    expect(jsonBody.logs[0]?.result?.id).toBe("scan-log-1");

    const detail = await getLog(new Request("http://localhost/api/logs/scan-log-1"), {
      params: Promise.resolve({ id: "scan-log-1" }),
    });
    const detailBody = (await detail.json()) as { log: { result: { url: string }; scanToken: string | null; userEmail: string | null } };
    expect(detailBody.log.result.url).toBe("https://example.com");
    expect(detailBody.log.scanToken).toBeNull();
    expect(detailBody.log.userEmail).toBeNull();
  });

  it("links the signed-in user email to the scan log", async () => {
    const token = createSessionToken({
      email: "ada@example.com",
      name: "Ada Lovelace",
      picture: null,
      sub: "google-sub-1",
    });
    const created = await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost",
          cookie: `${SESSION_COOKIE}=${token}`,
        },
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );
    expect(created.status).toBe(200);
    const body = (await created.json()) as { log: { userEmail: string | null } };
    expect(body.log.userEmail).toBe("ada@example.com");
    const stored = await getScanLog("scan-log-1");
    expect(stored?.userEmail).toBe("ada@example.com");
  });

  it("reopens a logged scan after the scan store is cleared", async () => {
    const { GET: getScan } = await import("@/app/api/scan/[id]/route");
    await postScan(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost" },
        body: JSON.stringify({ url: "https://example.com" }),
      }),
    );
    await resetStoreForTests();
    const reopened = await getScan(new Request("http://localhost/api/scan/scan-log-1"), {
      params: Promise.resolve({ id: "scan-log-1" }),
    });
    expect(reopened.status).toBe(200);
    const body = (await reopened.json()) as { overallScore: number };
    expect(body.overallScore).toBe(81);
  });
});
