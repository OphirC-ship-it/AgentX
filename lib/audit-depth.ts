import { parseRobots } from "@/lib/robots";
import type {
  AuditDepthReport,
  AuditLedgerRow,
  AuditPillar,
  AuditPillarStatus,
  ScanRecord,
  TeaserScan,
} from "@/lib/types";

const FIRST_WAVE_FILES = [
  "robots",
  "llmsTxt",
  "llmsFullTxt",
  "sitemap",
  "mcp",
  "aiPlugin",
  "agentJson",
  "openApi",
  "swagger",
  "search",
] as const;

export function buildAuditDepth(scan: ScanRecord): AuditDepthReport {
  const signals = scan.signals;
  const reliability = scan.reliability ?? signals?.reliability ?? null;
  const tls = scan.diagnostics?.tlsPool ?? null;
  const wwwTls = scan.diagnostics?.wwwTlsPool ?? null;
  const journey = scan.journey ?? null;
  const probes = reliability?.probes ?? [];
  const probeCount = probes.length || Object.keys(signals?.probes ?? {}).length;
  const identitiesSimulated = (signals?.http || reliability?.baseline ? 1 : 0) + probeCount;
  const repeatVisits = (reliability?.repeats.length ?? 0) * 2;
  const journeyPages = journey?.steps.length ?? 0;
  const internalPagesWalked = Math.max(0, journeyPages - (journeyPages > 0 ? 1 : 0));
  const dnsSslNodesVerified = (tls?.totalIps ?? 0) + (wwwTls?.totalIps ?? 0);
  const robotsRules = countRobotsRules(signals?.robots.rawPreview ?? null);
  const discoveryPaths = countDiscoveryPaths(scan);
  const liveChecks = countLiveChecks(scan);

  const strip = {
    liveChecks,
    identitiesSimulated,
    repeatVisits,
    internalPagesWalked,
    dnsSslNodesVerified,
    scanDurationMs: scan.latencyMs,
  };

  const pillars: AuditPillar[] = [
    infrastructurePillar(scan, dnsSslNodesVerified),
    policyPillar(scan, robotsRules),
    parityPillar(scan, probeCount),
    repeatPillar(scan),
    discoveryPillar(scan, discoveryPaths),
    journeyPillar(scan, journeyPages, internalPagesWalked),
  ];

  return {
    strip,
    pillars,
    ledger: buildLedger(scan, {
      liveChecks,
      robotsRules,
      probeCount,
      discoveryPaths,
      journeyPages,
      dnsSslNodesVerified,
    }),
  };
}

export function executiveAuditDepth(
  scan: ScanRecord | TeaserScan,
): Pick<AuditDepthReport, "strip" | "pillars"> | null {
  if ("locked" in scan && scan.locked) return scan.auditDepth ?? null;
  const full = scan as ScanRecord;
  if (full.auditDepth) return { strip: full.auditDepth.strip, pillars: full.auditDepth.pillars };
  if (full.signals || full.reliability || full.diagnostics || full.journey) {
    const built = buildAuditDepth(full);
    return { strip: built.strip, pillars: built.pillars };
  }
  return null;
}

export function resolveAuditDepth(scan: ScanRecord): AuditDepthReport | null {
  if (scan.auditDepth) return scan.auditDepth;
  if (scan.signals || scan.reliability || scan.diagnostics || scan.journey) return buildAuditDepth(scan);
  return null;
}

function countLiveChecks(scan: ScanRecord): number {
  const signals = scan.signals;
  const reliability = scan.reliability ?? signals?.reliability ?? null;
  let count = 0;
  if (signals?.http) count += 1;
  if (signals) count += FIRST_WAVE_FILES.length;
  count += Object.keys(signals?.probes ?? {}).length;
  if (reliability?.markdownProbe) count += 1;
  if (reliability?.discovery) {
    count += reliability.discovery.mcpEndpoints.filter(
      (item) =>
        !item.via.startsWith("link:") &&
        item.via !== "well-known-mcp" &&
        item.via !== "well-known-ai-plugin" &&
        item.via !== "well-known-agent-json",
    ).length;
    count += reliability.discovery.markdownAlternates.filter(
      (item) => item.source === "/index.md" || item.source === "html-alternate",
    ).length;
  }
  count += reliability?.repeats.length ?? 0;
  count += Math.max(0, (scan.journey?.steps.length ?? 0) - (scan.journey?.steps.length ? 1 : 0));
  count += scan.diagnostics?.tlsPool?.totalIps ?? 0;
  count += scan.diagnostics?.wwwTlsPool?.totalIps ?? 0;
  return count;
}

function countRobotsRules(rawPreview: string | null): number {
  if (!rawPreview) return 0;
  return parseRobots(rawPreview).groups.reduce((sum, group) => sum + group.rules.length, 0);
}

function countDiscoveryPaths(scan: ScanRecord): number {
  const discovery = scan.reliability?.discovery ?? scan.signals?.reliability?.discovery;
  if (!discovery) {
    const signals = scan.signals;
    if (!signals) return 0;
    return [
      signals.llms.llmsTxt.status,
      signals.llms.llmsFullTxt.status,
      signals.discovery.mcp.status,
      signals.discovery.agentJson.status,
      signals.discovery.aiPlugin.status,
    ].filter((status) => status != null).length;
  }
  return (
    1 +
    discovery.markdownAlternates.length +
    discovery.mcpEndpoints.length +
    discovery.linkHeaders.length
  );
}

function infrastructurePillar(scan: ScanRecord, nodes: number): AuditPillar {
  const tls = scan.diagnostics?.tlsPool;
  const www = scan.diagnostics?.wwwTlsPool;
  const healthy = (tls?.healthyIps ?? 0) + (www?.healthyIps ?? 0);
  const broken = (tls?.brokenIps ?? 0) + (www?.brokenIps ?? 0);
  if (!scan.url.startsWith("https://") && !scan.signals?.http.finalUrl.startsWith("https://")) {
    return {
      id: "infrastructure",
      label: "Infrastructure & secure connection",
      tested: "Checked the public homepage connection and response time.",
      found: scan.status === "ok" ? "The homepage answered, without a secure-connection pool to verify." : "The homepage connection could not be completed.",
      status: scan.status === "ok" ? "Attention" : "Blocked",
    };
  }
  if (!nodes) {
    return {
      id: "infrastructure",
      label: "Infrastructure & secure connection",
      tested: "Attempted to resolve public addresses and verify certificates.",
      found: "No public address results were recorded for this scan.",
      status: scan.status === "ok" ? "Attention" : "Blocked",
    };
  }
  const allMatch = broken === 0 && healthy === nodes;
  return {
    id: "infrastructure",
    label: "Infrastructure & secure connection",
    tested: `Resolved and certificate-checked ${nodes} public address${nodes === 1 ? "" : "es"}.`,
    found: allMatch
      ? `All ${nodes} addresses served a valid matching certificate.`
      : `${broken} of ${nodes} addresses failed the certificate check.`,
    status: allMatch ? "Verified" : broken === nodes ? "Blocked" : "Attention",
  };
}

function policyPillar(scan: ScanRecord, robotsRules: number): AuditPillar {
  const signals = scan.signals;
  const challenge = Boolean(signals?.http.challenge);
  const robotsPresent = Boolean(signals?.robots.present);
  const contentSignal = signals?.http.contentSignal || signals?.cloudflare?.contentSignal.raw;
  const robotsTag = signals?.http.xRobotsTag;
  const edge = Boolean(scan.cloudflare?.detected || signals?.cloudflare?.detected || signals?.http.headers["cf-ray"] || signals?.http.server);
  const tested = robotsPresent
    ? `Read the public crawl policy (${robotsRules} rule${robotsRules === 1 ? "" : "s"}) and checked content permissions plus edge protection.`
    : "Looked for a public crawl policy and checked content permissions plus edge protection.";
  if (challenge) {
    return {
      id: "policy",
      label: "Policy & protection",
      tested,
      found: "A security wall stopped the homepage before assistants could read it.",
      status: "Blocked",
    };
  }
  const restricted = Boolean(robotsTag && /noindex|none|noai/i.test(robotsTag));
  return {
    id: "policy",
    label: "Policy & protection",
    tested,
    found: [
      robotsPresent ? "A crawl policy was published." : "No crawl policy was published, so assistants default to allowed.",
      contentSignal ? "Content-permission signals were present." : "No extra content-permission signal was published.",
      edge ? "Edge protection signals were inspected." : "No named edge vendor was identified.",
      restricted ? "A restrictive indexing header was present." : "No restrictive indexing header was found.",
    ].join(" "),
    status: restricted ? "Attention" : "Verified",
  };
}

function parityPillar(scan: ScanRecord, probeCount: number): AuditPillar {
  const reliability = scan.reliability ?? scan.signals?.reliability ?? null;
  const scores = (reliability?.probes ?? [])
    .map((probe) => probe.similarityPct)
    .filter((value): value is number => typeof value === "number");
  const min = scores.length ? Math.min(...scores) : null;
  const max = scores.length ? Math.max(...scores) : null;
  const markdown = Boolean(reliability?.markdownProbe);
  const tested = `Compared a real Chrome visit against ${probeCount} AI assistant${probeCount === 1 ? "" : "s"}${
    markdown ? " and a Markdown request" : ""
  }, including challenge-page checks.`;
  if (!probeCount) {
    return {
      id: "parity",
      label: "AI identity & content match",
      tested: "Prepared identity and content-match checks.",
      found: "No assistant identity results were recorded for this scan.",
      status: "Attention",
    };
  }
  if (reliability?.softBlockDetected) {
    return {
      id: "parity",
      label: "AI identity & content match",
      tested,
      found:
        min != null
          ? `Assistants received a different or blocked page. Content match ranged from ${min}% to ${max}%.`
          : "Assistants received a different or blocked page than regular visitors.",
      status: reliability.probes.some((probe) => probe.verdict === "hard_blocked") ? "Blocked" : "Attention",
    };
  }
  return {
    id: "parity",
    label: "AI identity & content match",
    tested,
    found:
      min != null
        ? `Assistants received the same public page. Content match ranged from ${min}% to ${max}%.`
        : "Assistant visits completed against the browser baseline.",
    status: "Verified",
  };
}

function repeatPillar(scan: ScanRecord): AuditPillar {
  const repeats = scan.reliability?.repeats ?? scan.signals?.reliability?.repeats ?? [];
  if (!repeats.length) {
    return {
      id: "repeat",
      label: "Repeat-visit consistency",
      tested: "Prepared a first-visit and second-visit comparison.",
      found: "Repeat-visit results were not recorded for this scan.",
      status: "Attention",
    };
  }
  const issues = repeats.filter((item) => item.verdict !== "consistent");
  return {
    id: "repeat",
    label: "Repeat-visit consistency",
    tested: `Repeated ${repeats.length} identit${repeats.length === 1 ? "y" : "ies"} with cookies kept from the first visit.`,
    found: issues.length
      ? issues
          .map((item) =>
            item.verdict === "rate_limited_second_hit"
              ? `${item.identity} was limited on the second visit.`
              : item.verdict === "cookie_gated"
                ? `${item.identity} needed a cookie from the first visit before the second visit succeeded.`
                : `${item.identity} did not return the same page on both visits.`,
          )
          .join(" ")
      : "Both visits returned the same page for the browser and the assistant.",
    status: issues.some((item) => item.verdict === "rate_limited_second_hit")
      ? "Blocked"
      : issues.length
        ? "Attention"
        : "Verified",
  };
}

function discoveryPillar(scan: ScanRecord, pathCount: number): AuditPillar {
  const reliability = scan.reliability ?? scan.signals?.reliability ?? null;
  const foundMarkdown = Boolean(reliability?.discovery.markdownNegotiation.servedMarkdown);
  const foundFiles = Boolean(
    reliability?.markdownOrMcpDetected ||
      scan.signals?.llms.llmsTxt.present ||
      scan.signals?.discovery.mcp.present ||
      scan.signals?.discovery.agentJson.present,
  );
  return {
    id: "discovery",
    label: "AI discovery surfaces",
    tested: `Inspected ${pathCount || 0} discovery path${pathCount === 1 ? "" : "s"}, page headers, and a Markdown request.`,
    found: foundMarkdown
      ? "The site served a Markdown version for assistants."
      : foundFiles
        ? "Optional assistant discovery files or headers were found."
        : "No optional Markdown or agent files were published. That does not reduce the score.",
    status: foundMarkdown || foundFiles ? "Verified" : "Optional",
  };
}

function journeyPillar(scan: ScanRecord, pages: number, internal: number): AuditPillar {
  const steps = scan.journey?.steps ?? [];
  const buttons = steps.reduce((sum, step) => sum + step.buttons.length, 0);
  const forms = steps.reduce((sum, step) => sum + step.forms.length, 0);
  const blocked = steps.filter((step) => step.progression === "blocked").length;
  const friction = steps.filter((step) => step.progression === "friction").length;
  if (!pages) {
    return {
      id: "journey",
      label: "Live multi-step journey",
      tested: "Prepared a live browse of the homepage and internal pages.",
      found: "No journey pages were recorded for this scan.",
      status: "Attention",
    };
  }
  return {
    id: "journey",
    label: "Live multi-step journey",
    tested: `Opened the homepage and followed ${internal} internal page${internal === 1 ? "" : "s"}, inspecting ${buttons} button${
      buttons === 1 ? "" : "s"
    } and ${forms} form${forms === 1 ? "" : "s"}.`,
    found: blocked
      ? `${blocked} page${blocked === 1 ? "" : "s"} stopped the assistant.`
      : friction
        ? `${friction} page${friction === 1 ? "" : "s"} were a dead end.`
        : `Assistants could move through ${scan.journey?.navigableCount ?? pages} of ${pages} pages.`,
    status: blocked ? "Blocked" : friction ? "Attention" : "Verified",
  };
}

function buildLedger(
  scan: ScanRecord,
  counts: {
    liveChecks: number;
    robotsRules: number;
    probeCount: number;
    discoveryPaths: number;
    journeyPages: number;
    dnsSslNodesVerified: number;
  },
): AuditLedgerRow[] {
  const signals = scan.signals;
  const reliability = scan.reliability ?? signals?.reliability ?? null;
  const rows: AuditLedgerRow[] = [
    {
      layer: "Runtime",
      target: scan.url,
      count: counts.liveChecks,
      status: scan.status,
      finding: `${counts.liveChecks} live checks in ${scan.latencyMs} ms`,
    },
  ];

  for (const pool of [scan.diagnostics?.tlsPool, scan.diagnostics?.wwwTlsPool]) {
    if (!pool) continue;
    rows.push({
      layer: "Infrastructure & SSL",
      target: `${pool.hostname}:${pool.port}`,
      count: pool.totalIps,
      status: pool.brokenIps ? "mismatch" : "ok",
      finding: `${pool.healthyIps}/${pool.totalIps} IPs served a matching certificate`,
    });
    for (const result of pool.results) {
      rows.push({
        layer: "Infrastructure & SSL",
        target: result.ip,
        count: 1,
        status: result.status,
        finding: result.errorDetail || result.subjectCN || "Certificate checked",
      });
    }
  }

  rows.push({
    layer: "Policy & protection",
    target: "/robots.txt",
    count: counts.robotsRules,
    status: signals?.robots.present ? `HTTP ${signals.robots.status}` : "missing",
    finding: signals?.robots.present
      ? `${counts.robotsRules} rules parsed`
      : "No robots.txt; crawlers default to allowed",
  });
  rows.push({
    layer: "Policy & protection",
    target: "Content-Signal / X-Robots-Tag",
    count: 2,
    status: signals?.http.xRobotsTag || signals?.http.contentSignal ? "present" : "none",
    finding: `X-Robots-Tag: ${signals?.http.xRobotsTag || "none"} · Content-Signal: ${signals?.http.contentSignal || "none"}`,
  });
  rows.push({
    layer: "Policy & protection",
    target: "Cloudflare / WAF / bot protection",
    count: 1,
    status: signals?.http.challenge ? "challenge" : scan.cloudflare?.detected ? "detected" : "clear",
    finding: signals?.http.challenge
      ? signals.http.challengeReasons.join(", ") || "Challenge detected"
      : `server=${signals?.http.server || "n/a"} · cf-ray=${signals?.http.headers["cf-ray"] || "none"}`,
  });

  if (reliability) {
    rows.push({
      layer: "AI identity & parity",
      target: "Human Chrome baseline",
      count: 1,
      status: `HTTP ${reliability.baseline.status}`,
      finding: `${reliability.baseline.textLength} visible characters · ${reliability.baseline.finalUrl}`,
    });
    for (const probe of reliability.probes) {
      rows.push({
        layer: "AI identity & parity",
        target: probe.name,
        count: 1,
        status: probe.verdict,
        finding: `${probe.declaredPolicy} · HTTP ${probe.fingerprint.status} · ${probe.similarityPct ?? "n/a"}% parity · ${probe.summary}`,
      });
    }
    if (reliability.markdownProbe) {
      rows.push({
        layer: "AI identity & parity",
        target: "Accept: text/markdown",
        count: 1,
        status: reliability.markdownProbe.verdict,
        finding: reliability.markdownProbe.summary,
      });
    }
    for (const repeat of reliability.repeats) {
      rows.push({
        layer: "Repeat-visit consistency",
        target: repeat.identity,
        count: 2,
        status: repeat.verdict,
        finding: `Visit 1 HTTP ${repeat.visit1.status} → Visit 2 HTTP ${repeat.visit2.status} · ${repeat.visit1VsVisit2SimilarityPct}% · cookie ${
          repeat.visit1.setCookie ? "set" : "none"
        }`,
      });
    }
    rows.push({
      layer: "AI discovery",
      target: "Accept: text/markdown",
      count: 1,
      status: reliability.discovery.markdownNegotiation.servedMarkdown ? "served" : "fallback",
      finding: reliability.discovery.markdownNegotiation.contentType || "No Markdown content type",
    });
    for (const item of reliability.discovery.markdownAlternates) {
      rows.push({
        layer: "AI discovery",
        target: item.href,
        count: 1,
        status: item.present ? "present" : "not found",
        finding: `${item.source}${item.status != null ? ` · HTTP ${item.status}` : ""}`,
      });
    }
    for (const item of reliability.discovery.mcpEndpoints) {
      rows.push({
        layer: "AI discovery",
        target: item.url,
        count: 1,
        status: item.present ? "present" : "not found",
        finding: `${item.via}${item.status != null ? ` · HTTP ${item.status}` : ""}`,
      });
    }
    for (const header of reliability.discovery.linkHeaders) {
      rows.push({
        layer: "AI discovery",
        target: "Link header",
        count: 1,
        status: "present",
        finding: header,
      });
    }
  }

  for (const step of scan.journey?.steps ?? []) {
    rows.push({
      layer: "Live journey",
      target: step.url,
      count: 1,
      status: step.progression,
      finding: `${step.buttons.length} buttons · ${step.ctas.length} CTAs · ${step.forms.length} forms · HTTP ${step.status}`,
    });
  }

  return rows;
}

export function pillarTone(status: AuditPillarStatus): "good" | "watch" | "bad" | "optional" {
  if (status === "Verified") return "good";
  if (status === "Blocked") return "bad";
  if (status === "Optional") return "optional";
  return "watch";
}
