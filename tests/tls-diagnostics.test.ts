import { describe, expect, it } from "vitest";
import { buildScanDiagnostics, toDiagnosticsPreview } from "@/lib/deep-diagnostics";
import { toTeaser } from "@/lib/scoring";
import { auditTlsPool, summarizeTlsPool } from "@/lib/tls-diagnostics";
import type { ScanRecord, TlsIpResult } from "@/lib/types";

function ipResult(ip: string, status: TlsIpResult["status"], cn: string, san: string[]): TlsIpResult {
  return {
    ip,
    family: "IPv4",
    status,
    subjectCN: cn,
    sanList: san,
    issuer: "GeoTrust TLS RSA CA G1",
    validTo: "Apr  9 23:59:59 2027 GMT",
    errorDetail:
      status === "ok"
        ? null
        : `Hostname/IP does not match certificate's altnames: Host: 555.co.il. is not in the cert's altnames: DNS:${san[0]}`,
  };
}

describe("TLS pool diagnostics", () => {
  it("summarizes a partial round-robin mismatch across 4 healthy and 1 broken IP", async () => {
    const healthy = ["31.154.3.64", "194.90.184.238", "62.0.29.140", "31.154.41.204"];
    const broken = "194.90.184.247";
    const pool = await auditTlsPool("555.co.il", {
      resolveAddresses: async () => [...healthy, broken],
      probeIp: async (ip) =>
        ip === broken
          ? ipResult(ip, "cert_mismatch", "*.9000000.co.il", ["*.9000000.co.il", "9000000.co.il"])
          : ipResult(ip, "ok", "*.555.co.il", ["*.555.co.il", "555.co.il"]),
    });

    expect(pool.totalIps).toBe(5);
    expect(pool.healthyIps).toBe(4);
    expect(pool.brokenIps).toBe(1);
    expect(pool.estimatedFailureRatePct).toBe(20);
    expect(pool.diagnosis?.issueType).toBe("tls-partial");
    expect(pool.diagnosis?.impactSummary).toContain("1 of 5");
    expect(pool.diagnosis?.whyBrowserLooksFine).toMatch(/Round-robin DNS/i);
    expect(pool.diagnosis?.verificationCommand).toContain("openssl s_client -servername 555.co.il -connect 194.90.184.247:443");
    expect(pool.results.find((row) => row.ip === broken)?.subjectCN).toBe("*.9000000.co.il");
  });

  it("marks a full mismatch when every IP presents the wrong certificate", () => {
    const pool = summarizeTlsPool("555.co.il", 443, [
      ipResult("31.154.3.64", "cert_mismatch", "*.9000000.co.il", ["*.9000000.co.il"]),
      ipResult("194.90.184.247", "cert_mismatch", "*.9000000.co.il", ["*.9000000.co.il"]),
    ]);
    expect(pool.healthyIps).toBe(0);
    expect(pool.brokenIps).toBe(2);
    expect(pool.estimatedFailureRatePct).toBe(100);
    expect(pool.diagnosis?.issueType).toBe("tls-full-mismatch");
    expect(pool.diagnosis?.severity).toBe("critical");
  });

  it("keeps IP-level evidence out of the free teaser preview", () => {
    const pool = summarizeTlsPool("555.co.il", 443, [
      ipResult("31.154.3.64", "ok", "*.555.co.il", ["*.555.co.il", "555.co.il"]),
      ipResult("194.90.184.247", "cert_mismatch", "*.9000000.co.il", ["*.9000000.co.il", "9000000.co.il"]),
    ]);
    const diagnostics = buildScanDiagnostics({
      url: "https://555.co.il/",
      tlsPool: pool,
      wwwTlsPool: null,
      signals: null,
    });
    const preview = toDiagnosticsPreview(diagnostics);
    const scan: ScanRecord = {
      id: "scan-tls",
      url: "https://555.co.il/",
      createdAt: new Date().toISOString(),
      latencyMs: 12,
      status: "ok",
      error: null,
      diagnostics,
      overallScore: 70,
      subScores: { access: 70, readability: 70, metadata: 70, discovery: 0, policy: 70 },
      highlights: ["Intermittent TLS"],
      agents: [],
      signals: null,
      requesterIp: null,
    };
    const teaser = toTeaser(scan);
    const serialized = JSON.stringify(teaser);
    expect(preview?.hasIssues).toBe(true);
    expect(preview?.warnings[0]?.headline).toMatch(/Sign in to view exact affected server IPs/);
    expect(teaser).not.toHaveProperty("diagnostics");
    expect(serialized).not.toContain("194.90.184.247");
    expect(serialized).not.toContain("openssl s_client");
    expect(serialized).not.toContain("*.9000000.co.il");
  });
});
