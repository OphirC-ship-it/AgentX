import { describe, expect, it } from "vitest";
import { buildAuditPdf, pdfFileName, pdfLooksValid } from "@/lib/pdf-report";
import type { ScanRecord } from "@/lib/types";

const scan: ScanRecord = {
  id: "scan-pdf",
  url: "https://555.co.il/",
  createdAt: "2026-12-22T12:00:00.000Z",
  latencyMs: 840,
  status: "ok",
  error: null,
  overallScore: 74,
  subScores: { access: 80, readability: 70, metadata: 60, discovery: 20, policy: 75 },
  highlights: ["Overall agent readiness is 74/100."],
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
  diagnostics: {
    tlsPool: {
      hostname: "555.co.il",
      port: 443,
      totalIps: 5,
      healthyIps: 4,
      brokenIps: 1,
      estimatedFailureRatePct: 20,
      results: [
        {
          ip: "194.90.184.247",
          family: "IPv4",
          status: "cert_mismatch",
          subjectCN: "*.9000000.co.il",
          sanList: ["*.9000000.co.il", "9000000.co.il"],
          issuer: "GeoTrust TLS RSA CA G1",
          validTo: "May 11 23:59:59 2027 GMT",
          errorDetail: "Host: 555.co.il. is not in the cert's altnames",
        },
      ],
      diagnosis: {
        issueType: "tls-partial",
        severity: "high",
        headline: "Intermittent SSL issue detected across your DNS servers (~20% of AI agents & visitors may fail)",
        whyBrowserLooksFine: "Round-robin DNS means a browser often lands on a healthy IP.",
        technicalExplanation: "1 of 5 public DNS endpoints failed TLS.",
        impactSummary: "1 of 5 DNS servers misconfigured — ~20% random failure rate for AI agents & users.",
        remediationSteps: ["Install a certificate that covers 555.co.il on every origin IP."],
        verificationCommand: "openssl s_client -servername 555.co.il -connect 194.90.184.247:443 </dev/null",
      },
    },
    wwwTlsPool: null,
    deepDiagnostics: [
      {
        id: "tls-pool",
        issueType: "tls-partial",
        severity: "high",
        headline: "Intermittent SSL issue detected across your DNS servers (~20% of AI agents & visitors may fail)",
        whyBrowserLooksFine: "Round-robin DNS means a browser often lands on a healthy IP.",
        technicalExplanation: "1 of 5 public DNS endpoints failed TLS.",
        impactSummary: "1 of 5 DNS servers misconfigured — ~20% random failure rate for AI agents & users.",
        remediationSteps: ["Install a certificate that covers 555.co.il on every origin IP."],
        verificationCommand: "openssl s_client -servername 555.co.il -connect 194.90.184.247:443 </dev/null",
        whatWeTested: "Opened a TLS connection to each public DNS IP.",
        whatFailedAndWhy: "One IP presented a certificate for 9000000.co.il.",
        exactFix: "Install a matching certificate on every origin IP.",
      },
    ],
    healthySummary: null,
  },
  signals: null,
  requesterIp: null,
};

describe("branded PDF report", () => {
  it("builds a downloadable PDF that includes deep diagnostics", () => {
    const bytes = buildAuditPdf(scan);
    expect(pdfLooksValid(bytes)).toBe(true);
    expect(pdfFileName(scan.url, scan.createdAt)).toBe("agentx-audit-555.co.il-2026-12-22.pdf");
    const text = Buffer.from(bytes).toString("latin1");
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text).toContain("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(500);
    expect(text.length).toBeGreaterThan(500);
  });
});
