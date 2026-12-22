import type {
  DeepDiagnosticIssue,
  DiagnosticsPreview,
  ScanDiagnostics,
  ScanSignals,
  TlsPoolReport,
} from "@/lib/types";

export function buildScanDiagnostics(input: {
  url: string;
  tlsPool: TlsPoolReport | null;
  wwwTlsPool: TlsPoolReport | null;
  signals: ScanSignals | null;
}): ScanDiagnostics {
  const deepDiagnostics = collectDeepDiagnostics(input);
  const tlsHealthy = input.tlsPool ? input.tlsPool.brokenIps === 0 && input.tlsPool.totalIps > 0 : null;
  return {
    tlsPool: input.tlsPool,
    wwwTlsPool: input.wwwTlsPool,
    deepDiagnostics,
    healthySummary:
      tlsHealthy && deepDiagnostics.length === 0
        ? "All DNS/TLS endpoints healthy"
        : tlsHealthy
          ? "All DNS/TLS endpoints healthy"
          : null,
  };
}

export function toDiagnosticsPreview(diagnostics: ScanDiagnostics | null | undefined): DiagnosticsPreview | null {
  if (!diagnostics) return null;
  const warnings = diagnostics.deepDiagnostics.map((issue) => ({
    issueType: issue.issueType,
    severity: issue.severity,
    headline: gatedHeadline(issue),
    explanation: gatedExplanation(issue),
  }));
  return {
    hasIssues: warnings.length > 0,
    tlsHealthy: diagnostics.tlsPool ? diagnostics.tlsPool.brokenIps === 0 : null,
    warnings,
  };
}

export function apexWwwHostname(hostname: string): string | null {
  const host = hostname.replace(/\.$/, "").toLowerCase();
  if (!host || host.startsWith("www.") || !host.includes(".")) return null;
  return `www.${host}`;
}

function collectDeepDiagnostics(input: {
  url: string;
  tlsPool: TlsPoolReport | null;
  wwwTlsPool: TlsPoolReport | null;
  signals: ScanSignals | null;
}): DeepDiagnosticIssue[] {
  const issues: DeepDiagnosticIssue[] = [];
  const host = hostnameOf(input.url);

  if (input.tlsPool?.diagnosis) {
    issues.push(fromTlsDiagnosis("tls-pool", input.tlsPool));
  }

  const apexIssue = apexWwwIssue(host, input.tlsPool, input.wwwTlsPool);
  if (apexIssue) issues.push(apexIssue);

  if (input.signals) {
    issues.push(...wafIssues(input.signals));
    issues.push(...enforcementIssues(input.signals));
    issues.push(...metadataIssues(input.signals));
    issues.push(...actionabilityIssues(input.signals));
  }

  return issues;
}

function fromTlsDiagnosis(id: string, pool: TlsPoolReport): DeepDiagnosticIssue {
  const diagnosis = pool.diagnosis!;
  return {
    id,
    ...diagnosis,
    whatWeTested: `Opened a TLS connection to each public DNS IP for ${pool.hostname} (up to ${pool.totalIps} addresses) with SNI ${pool.hostname}, then checked certificate identity and expiry.`,
    whatFailedAndWhy: diagnosis.technicalExplanation,
    exactFix: diagnosis.remediationSteps.join(" "),
  };
}

function apexWwwIssue(
  host: string,
  tlsPool: TlsPoolReport | null,
  wwwTlsPool: TlsPoolReport | null,
): DeepDiagnosticIssue | null {
  const wwwHost = apexWwwHostname(host);
  if (!wwwHost || !tlsPool || !wwwTlsPool) return null;
  const apexBroken = tlsPool.brokenIps > 0;
  const wwwHealthy = wwwTlsPool.totalIps > 0 && wwwTlsPool.brokenIps === 0;
  const apexHealthy = tlsPool.totalIps > 0 && tlsPool.brokenIps === 0;
  const wwwBroken = wwwTlsPool.brokenIps > 0;
  if (apexBroken && wwwHealthy) {
    return {
      id: "apex-www",
      issueType: "apex-www-mismatch",
      severity: "high",
      headline: `Apex host ${host} has TLS problems while ${wwwHost} looks healthy`,
      whyBrowserLooksFine: `People often type ${wwwHost} or get redirected there, so the browser never hits the broken apex certificate path.`,
      technicalExplanation: `${host} failed TLS on ${tlsPool.brokenIps} of ${tlsPool.totalIps} IPs, while ${wwwHost} passed on ${wwwTlsPool.healthyIps} of ${wwwTlsPool.totalIps} IPs.`,
      impactSummary: `AI agents and strict clients that request https://${host}/ can fail even when https://${wwwHost}/ works.`,
      remediationSteps: [
        `Put a valid certificate for ${host} on every apex DNS IP.`,
        `Or redirect https://${host}/ to https://${wwwHost}/ with a valid apex certificate on the redirect hop.`,
      ],
      verificationCommand: tlsPool.diagnosis?.verificationCommand ?? `openssl s_client -servername ${host} -connect ${host}:443 </dev/null`,
      whatWeTested: `Compared TLS health for apex ${host} and www host ${wwwHost}.`,
      whatFailedAndWhy: `The apex certificate path is unhealthy while www succeeds.`,
      exactFix: `Serve a matching certificate on the apex IPs or redirect cleanly to ${wwwHost} over valid HTTPS.`,
    };
  }
  if (apexHealthy && wwwBroken) {
    return {
      id: "apex-www",
      issueType: "apex-www-mismatch",
      severity: "medium",
      headline: `${wwwHost} has TLS problems while apex ${host} looks healthy`,
      whyBrowserLooksFine: `Visitors who stay on ${host} never see the www certificate failure.`,
      technicalExplanation: `${wwwHost} failed TLS on ${wwwTlsPool.brokenIps} of ${wwwTlsPool.totalIps} IPs.`,
      impactSummary: `Clients that normalize to www can fail even though the apex host works.`,
      remediationSteps: [`Install a certificate covering ${wwwHost} on every www DNS IP.`],
      verificationCommand: wwwTlsPool.diagnosis?.verificationCommand ?? null,
      whatWeTested: `Compared TLS health for apex ${host} and www host ${wwwHost}.`,
      whatFailedAndWhy: `${wwwHost} presented an invalid or unreachable TLS configuration.`,
      exactFix: `Repair the www certificate and DNS endpoints.`,
    };
  }
  return null;
}

function wafIssues(signals: ScanSignals): DeepDiagnosticIssue[] {
  const probes = Object.values(signals.probes ?? {});
  const blocked = probes.filter((probe) => probe.role !== "training" && probe.observedHttp.blocked);
  if (!blocked.length && !signals.http.challenge) return [];
  const names = blocked.map((probe) => probe.name);
  const baselineOk = signals.http.status > 0 && signals.http.status < 400 && !signals.http.challenge;
  return [
    {
      id: "waf-ai-ua",
      issueType: "waf-cdn-block",
      severity: "critical",
      headline: baselineOk
        ? "A WAF or CDN is blocking specific AI user-agents"
        : "The homepage itself is challenged or blocked at the edge",
      whyBrowserLooksFine:
        "A normal browser User-Agent often receives HTTP 200, while GPTBot, ChatGPT-User, ClaudeBot, or PerplexityBot receive a challenge or 403.",
      technicalExplanation: names.length
        ? `Live probes were blocked for: ${names.join(", ")}. Baseline homepage status: HTTP ${signals.http.status}${signals.http.challenge ? " with a challenge page" : ""}.`
        : `Homepage challenge detected: ${signals.http.challengeReasons.join("; ") || `HTTP ${signals.http.status}`}.`,
      impactSummary: "Search and user agents cannot read the same page a person sees in a browser.",
      remediationSteps: [
        "Allow verified search and user-agent traffic in the WAF/CDN bot rules.",
        "Keep training-crawler blocks separate from search and personal-agent access.",
        "Re-run the live User-Agent probes after the rule change.",
      ],
      verificationCommand: `curl -I -A "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ChatGPT-User/1.0; +https://openai.com/bot)" ${signals.url}`,
      whatWeTested: "Fetched the homepage with a baseline AgentX client and with live AI User-Agent probes.",
      whatFailedAndWhy: names.length
        ? `${names.join(", ")} did not receive the same successful response as the baseline fetch.`
        : "The baseline homepage response was a block or challenge.",
      exactFix: "Update WAF/CDN rules so search and user agents can fetch public pages.",
    },
  ];
}

function enforcementIssues(signals: ScanSignals): DeepDiagnosticIssue[] {
  const gaps = Object.values(signals.probes ?? {}).filter((probe) => probe.enforcementGap);
  if (!gaps.length) return [];
  const names = gaps.map((probe) => probe.name);
  return [
    {
      id: "robots-enforcement-gap",
      issueType: "robots-enforcement-gap",
      severity: "medium",
      headline: "robots.txt declares a block that the live server does not enforce",
      whyBrowserLooksFine: "Browsers ignore robots.txt, and these crawlers still received HTTP 200 from the origin or CDN.",
      technicalExplanation: `${names.join(", ")} ${names.length === 1 ? "is" : "are"} disallowed in robots.txt, but the live User-Agent probe returned HTTP 200 without a challenge.`,
      impactSummary: "The published policy and the live edge behavior disagree, so audits and real crawler access can diverge.",
      remediationSteps: [
        "If the robots.txt block is intentional, enforce it at the WAF/CDN as well.",
        "If the crawler should be allowed, remove the Disallow rule so the declared policy matches live HTTP.",
      ],
      verificationCommand: `curl -s ${new URL(signals.url).origin}/robots.txt`,
      whatWeTested: "Compared robots.txt / Content-Signal declarations with live User-Agent HTTP probes.",
      whatFailedAndWhy: "Declared policy says blocked, but the server still returned the page.",
      exactFix: "Make robots.txt and edge enforcement match the intended policy.",
    },
  ];
}

function metadataIssues(signals: ScanSignals): DeepDiagnosticIssue[] {
  if (!signals.html || signals.html.jsonLdCount > 0) return [];
  return [
    {
      id: "missing-structured-data",
      issueType: "missing-structured-data",
      severity: "low",
      headline: "No JSON-LD structured data was found on the homepage",
      whyBrowserLooksFine: "People can still read the visual page; agents lose machine-readable names, offers, and organization facts.",
      technicalExplanation: "The homepage HTML contained 0 application/ld+json blocks.",
      impactSummary: "AI agents have less reliable structured facts to quote or act on.",
      remediationSteps: [
        "Add JSON-LD for Organization or WebSite on the homepage.",
        "Include name, url, and sameAs profiles where they exist.",
      ],
      verificationCommand: `curl -s ${signals.url} | grep -i 'application/ld+json'`,
      whatWeTested: "Parsed the server-rendered homepage for JSON-LD script blocks.",
      whatFailedAndWhy: "No structured data types were present.",
      exactFix: "Publish valid JSON-LD on the homepage.",
    },
  ];
}

function actionabilityIssues(signals: ScanSignals): DeepDiagnosticIssue[] {
  const actionability = signals.html?.actionability;
  if (!actionability || actionability.formCount > 0) return [];
  return [
    {
      id: "zero-interactive-forms",
      issueType: "missing-forms",
      severity: "low",
      headline: "No interactive HTML forms were found for agents to complete",
      whyBrowserLooksFine: "People can still phone or email, or use a widget injected later by JavaScript that this HTML scan cannot see.",
      technicalExplanation: actionability.summary,
      impactSummary: "Personal agents cannot submit a lead, booking, or contact request from static HTML.",
      remediationSteps: [
        "Add a server-rendered contact or lead form with labeled inputs and a submit control.",
        "Keep mailto: and tel: links as fallbacks, not the only path.",
      ],
      verificationCommand: `curl -s ${signals.url} | grep -i '<form'`,
      whatWeTested: "Counted homepage forms, inputs, submit controls, mailto links, and tel links.",
      whatFailedAndWhy: "The HTML contained zero interactive forms.",
      exactFix: "Expose a real HTML form in the server-rendered page.",
    },
  ];
}

function gatedHeadline(issue: DeepDiagnosticIssue): string {
  if (issue.issueType === "tls-partial") {
    return `${issue.headline} — Sign in to view exact affected server IPs, certificate details, and DevOps fix steps`;
  }
  return `${issue.headline} — Sign in to view the root-cause evidence and exact fix`;
}

function gatedExplanation(issue: DeepDiagnosticIssue): string {
  if (issue.issueType.startsWith("tls-")) {
    return issue.impactSummary;
  }
  return issue.impactSummary;
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
