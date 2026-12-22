import { describe, expect, it } from "vitest";
import { openScan, sealScan, sealUncompressedScanForTests } from "@/lib/scan-token";
import type { ScanRecord } from "@/lib/types";

const scan: ScanRecord = {
  id: "scan-token-1",
  url: "https://example.com/",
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

describe("scan token", () => {
  it("round-trips a scan record and rejects tampering", () => {
    const token = sealScan(scan);
    expect(token.startsWith("v2.")).toBe(true);
    expect(openScan(token)?.id).toBe(scan.id);
    expect(openScan(token.slice(0, -2) + "xx")).toBeNull();
    expect(openScan("not-a-token")).toBeNull();
  });

  it("opens legacy uncompressed v1 tokens", () => {
    const token = sealUncompressedScanForTests(scan);
    expect(token.startsWith("v1.")).toBe(true);
    expect(openScan(token)?.url).toBe(scan.url);
  });
});
