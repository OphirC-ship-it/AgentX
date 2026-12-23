import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeLogRows } from "@/lib/cdn-logs/analyze";
import { classifyUserAgent } from "@/lib/cdn-logs/classify";
import { compareScanToLogs } from "@/lib/cdn-logs/compare";
import { screenLogUpload } from "@/lib/cdn-logs/screen";
import { persistenceMode } from "@/lib/firebase-admin";
import { openSecret, sealSecret } from "@/lib/secret-box";
import type { ScanRecord } from "@/lib/types";

const fixtures = path.join(process.cwd(), "tests", "fixtures");

describe("log screening", () => {
  it("falls back when Firebase credentials are missing", () => {
    expect(persistenceMode()).toBe("ephemeral-file");
  });

  it("accepts the Saloona Cloudflare CSV and drops personal fields", () => {
    const bytes = readFileSync(path.join(fixtures, "saloona-logs.csv"));
    const result = screenLogUpload({ filename: "logs.csv", bytes, declaredType: "text/csv" });
    expect(result.screening.verdict === "passed" || result.screening.verdict === "passed_with_cleaning").toBe(true);
    expect(result.screening.provider).toBe("cloudflare");
    expect(result.rows.length).toBeGreaterThan(1900);
    expect(result.rows.every((row) => !("clientIP" in row))).toBe(true);
  });

  it("rejects archives and binaries", () => {
    const zip = screenLogUpload({ filename: "logs.zip", bytes: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]) });
    expect(zip.screening.verdict).toBe("rejected");
    const exe = screenLogUpload({ filename: "logs.csv", bytes: Buffer.from([0x4d, 0x5a, 0x90, 0x00]) });
    expect(exe.screening.verdict).toBe("rejected");
  });

  it("neutralizes formula, markup, prompt injection, oversized fields, and IPs", () => {
    const bytes = readFileSync(path.join(fixtures, "malicious-logs.csv"));
    const result = screenLogUpload({ filename: "malicious-logs.csv", bytes, declaredType: "text/csv" });
    expect(result.screening.verdict).toBe("passed_with_cleaning");
    expect(result.screening.droppedPersonalFields).toContain("clientIP");
    expect(result.screening.findings.some((item) => item.code === "formula")).toBe(true);
    expect(result.screening.findings.some((item) => item.code === "markup")).toBe(true);
    expect(result.screening.findings.some((item) => item.code === "prompt")).toBe(true);
    expect(result.screening.findings.some((item) => item.code === "truncated")).toBe(true);
    expect(result.rows.some((row) => row.userAgent.startsWith("'="))).toBe(true);
    expect(result.rows.some((row) => row.userAgent.includes("<script>"))).toBe(false);
    expect(result.rows.some((row) => /ignore previous instructions/i.test(row.userAgent))).toBe(false);
    expect(JSON.stringify(result.rows)).not.toMatch(/203\.0\.113\.|198\.51\.100\.|192\.0\.2\./);
  });
});

describe("log analysis", () => {
  it("classifies the Saloona sample the same way as the reference analysis", () => {
    const screened = screenLogUpload({
      filename: "logs.csv",
      bytes: readFileSync(path.join(fixtures, "saloona-logs.csv")),
    });
    const analysis = analyzeLogRows(screened.rows);
    expect(analysis.sampleSize).toBe(screened.rows.length);
    const cog = analysis.agents.find((agent) => agent.name === "CogBot");
    const claude = analysis.agents.find((agent) => agent.name === "ClaudeBot");
    const gpt = analysis.agents.find((agent) => agent.name === "GPTBot");
    expect(cog?.requests).toBeGreaterThan(800);
    expect(claude?.blockedSharePct).toBeGreaterThan(90);
    expect(gpt?.allowedSharePct).toBeGreaterThan(70);
    expect(analysis.groups.some((group) => group.group === "ai_training")).toBe(true);
    expect(analysis.suspicious.some((item) => item.kind === "malformed")).toBe(true);
    expect(analysis.unseenScanAgents).toContain("ChatGPT-User");
    expect(classifyUserAgent("Mozilla/5.0 (compatible; GPTBot/1.4)").group).toBe("ai_training");
  });
});

describe("scan vs logs comparison", () => {
  it("matches blocked ClaudeBot and flags missing assistants as unconfirmed", () => {
    const screened = screenLogUpload({
      filename: "logs.csv",
      bytes: readFileSync(path.join(fixtures, "saloona-logs.csv")),
    });
    const analysis = analyzeLogRows(screened.rows);
    const slim = JSON.parse(readFileSync(path.join(fixtures, "saloona-scan.json"), "utf8")) as {
      id: string;
      url: string;
      createdAt: string;
      overallScore: number;
      agents: ScanRecord["agents"];
    };
    const scan = {
      id: slim.id,
      url: slim.url,
      createdAt: slim.createdAt,
      latencyMs: 1,
      status: "ok",
      error: null,
      overallScore: slim.overallScore,
      subScores: { access: 1, readability: 1, metadata: 1, discovery: 1, policy: 1 },
      highlights: [],
      agents: slim.agents,
      signals: null,
      requesterIp: null,
    } as ScanRecord;
    const comparison = compareScanToLogs(scan, analysis, "analysis-1");
    const claude = comparison.agents.find((agent) => agent.agentId === "claudebot");
    const chatgpt = comparison.agents.find((agent) => agent.agentId === "chatgpt-user");
    const meta = comparison.agents.find((agent) => agent.agentId === "meta-externalagent");
    expect(claude?.verdict).toBe("match");
    expect(chatgpt?.verdict).toBe("cant_confirm");
    expect(meta?.logRequests).toBeGreaterThan(0);
    expect(comparison.bottomLine.length).toBeGreaterThan(10);
  });
});

describe("CDN token sealing", () => {
  it("round-trips a token without returning it in public site payloads", () => {
    const sealed = sealSecret("cf-secret-token");
    expect(sealed).not.toContain("cf-secret-token");
    expect(openSecret(sealed)).toBe("cf-secret-token");
  });
});
