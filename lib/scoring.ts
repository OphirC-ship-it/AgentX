import { AGENTS } from "@/lib/agents";
import { buildCloudflareReport, cloudflareHighlights, toCloudflareTeaser } from "@/lib/cloudflare";
import { mergeContentSignals } from "@/lib/content-signal";
import { declaredPolicyFor } from "@/lib/declared-policy";
import { ACCESS_AGENT_TOKENS, TRAINING_AGENT_TOKENS } from "@/lib/ua-probe";
import { toDiagnosticsPreview } from "@/lib/deep-diagnostics";
import { publicVisitorReport } from "@/lib/visitors";
import { buildReadiness, type ReadinessContext, type ReadinessReport } from "@/lib/readiness";
import { localizeMuseReport } from "@/lib/muse-ready";
import type {
  AgentReport,
  AgentStatus,
  CloudflareReport,
  ObservedHttp,
  ScanSignals,
  SubScores,
  TeaserScan,
  ScanRecord,
} from "@/lib/types";

export const SCORE_WEIGHTS = {
  access: 0.35,
  readability: 0.3,
  metadata: 0.25,
  policy: 0.1,
} as const;

export function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function scoreSignals(signals: ScanSignals, context: ReadinessContext = {}): {
  overallScore: number;
  getInScore: number;
  actionScore: number;
  readiness: ReadinessReport;
  subScores: SubScores;
  highlights: string[];
  agents: AgentReport[];
  cloudflare: CloudflareReport;
} {
  const subScores: SubScores = {
    access: scoreAccess(signals),
    readability: scoreReadability(signals),
    metadata: scoreMetadata(signals),
    discovery: scoreDiscovery(signals),
    policy: scorePolicy(signals),
  };

  let overallScore = clampScore(
    subScores.access * SCORE_WEIGHTS.access +
      subScores.readability * SCORE_WEIGHTS.readability +
      subScores.metadata * SCORE_WEIGHTS.metadata +
      subScores.policy * SCORE_WEIGHTS.policy,
  );
  if (signals.http.challenge || signals.http.status >= 400) {
    overallScore = Math.min(overallScore, 39);
  }

  const readiness = buildReadiness(signals, overallScore, context);
  overallScore = readiness.overall;

  const agents = AGENTS.map((agent) => buildAgentReport(agent.id, signals));
  const cloudflare = buildCloudflareReport(signals);
  const highlights = buildHighlights(signals, agents, overallScore, cloudflare);
  highlights.unshift(`Agents can get in: ${readiness.getIn}/100. Agents can get things done: ${readiness.action}/100.`);
  return {
    overallScore,
    getInScore: readiness.getIn,
    actionScore: readiness.action,
    readiness,
    subScores,
    highlights: highlights.slice(0, 12),
    agents,
    cloudflare,
  };
}

export function toTeaser(scan: ScanRecord): TeaserScan {
  return {
    id: scan.id,
    url: scan.url,
    createdAt: scan.createdAt,
    latencyMs: scan.latencyMs,
    status: scan.status,
    error: scan.error,
    errorDetails: scan.errorDetails ?? null,
    diagnosticsPreview: toDiagnosticsPreview(scan.diagnostics),
    overallScore: scan.overallScore,
    subScores: scan.subScores,
    highlights: scan.highlights,
    agents: scan.agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      status: agent.status,
      summary: agent.summary,
      declaredPolicy: agent.declaredPolicy,
      observedHttp: agent.observedHttp,
      enforcementGap: agent.enforcementGap,
    })),
    cloudflare: scan.cloudflare ? toCloudflareTeaser(scan.cloudflare) : undefined,
    actionability: scan.actionability ?? scan.signals?.html?.actionability ?? null,
    journey: scan.journey ?? null,
    reliabilitySummary: scan.reliability?.executiveSummary ?? scan.signals?.reliability?.executiveSummary ?? null,
    markdownOrMcpDetected: Boolean(scan.reliability?.markdownOrMcpDetected ?? scan.signals?.reliability?.markdownOrMcpDetected),
    auditDepth: scan.auditDepth
      ? { strip: scan.auditDepth.strip, pillars: scan.auditDepth.pillars }
      : null,
    visitors: scan.visitors ? publicVisitorReport(scan.visitors) : null,
    getInScore: scan.getInScore ?? scan.readiness?.getIn ?? scan.overallScore,
    actionScore: scan.actionScore ?? scan.readiness?.action,
    readiness: scan.readiness ?? null,
    museReady: scan.museReady ? localizeMuseReport(scan.museReady, "en") : null,
    instinctProbe: scan.instinctProbe
      ? { ...scan.instinctProbe, userAgent: null }
      : null,
    locked: true,
  };
}

function scoreAccess(signals: ScanSignals): number {
  let score = 100;
  const { http } = signals;
  if (http.status >= 400) score -= 45;
  if (http.status === 0) score -= 60;
  if (http.challenge) score -= 40;

  for (const token of ACCESS_AGENT_TOKENS) {
    const declared = declaredPolicyFor(token, signals);
    const probe = probeForToken(token, signals);
    if (declared === "Blocked") score -= 8;
    if (probe && (probe.observedHttp.status !== 200 || probe.observedHttp.challenge || probe.observedHttp.blocked)) {
      score -= 8;
    } else if (probe?.parityVerdict === "degraded_partial") {
      score -= 4;
    }
  }
  if (signals.reliability?.repeatIssueDetected) score -= 8;
  return clampScore(score);
}

function scoreReadability(signals: ScanSignals): number {
  const html = signals.html;
  if (!html) return signals.http.challenge ? 10 : 25;
  let score = 35;
  if (html.textLength > 800) score += 25;
  else if (html.textLength > 250) score += 15;
  else if (html.textLength > 80) score += 6;
  if (html.textDensity >= 0.08) score += 12;
  else if (html.textDensity >= 0.03) score += 6;
  if (!html.jsShell) score += 12;
  else score -= 18;
  score += Math.min(12, html.landmarks.length * 3);
  if (html.title) score += 4;
  if (html.h1Count > 0) score += 4;
  if (html.unlabeledControls > 8) score -= 8;
  return clampScore(score);
}

function scoreMetadata(signals: ScanSignals): number {
  const html = signals.html;
  let score = 20;
  if (html?.jsonLdCount) score += 22;
  if (html?.openGraph.length) score += 14;
  if (html?.metaDescription) score += 8;
  if (html?.hasCanonical) score += 6;
  if (signals.discovery.sitemap.present) score += 16;
  return clampScore(score);
}

function scoreDiscovery(signals: ScanSignals): number {
  let score = 15;
  if (signals.discovery.mcp.present) score += 25;
  if (signals.discovery.aiPlugin.present) score += 20;
  if (signals.discovery.agentJson.present) score += 20;
  if (signals.discovery.openApi.present || signals.discovery.swagger.present) score += 20;
  if (signals.html?.openApiHints.length) score += 10;
  if (signals.llms.llmsTxt.present) score += 10;
  if (signals.discovery.searchForAgents?.present) score += 12;
  return clampScore(score);
}

function scorePolicy(signals: ScanSignals): number {
  let score = 100;
  const robotsTag = (signals.http.xRobotsTag || "").toLowerCase();
  const contentSignal = mergeContentSignals(signals.robots.rawPreview, signals.http.contentSignal);
  const userAgentBlocked = ACCESS_AGENT_TOKENS.some((token) => declaredPolicyFor(token, signals) === "Blocked");
  if ((robotsTag.includes("noindex") || robotsTag.includes("none") || robotsTag.includes("noai")) && userAgentBlocked) {
    score -= 28;
  } else if (robotsTag.includes("noindex") || robotsTag.includes("none")) {
    score -= 12;
  }
  if (contentSignal.search === "no" || contentSignal.aiInput === "no") score -= 16;
  if (signals.cloudflare?.botPreferenceSync.detected) score += 0;
  const delays = ACCESS_AGENT_TOKENS.map((token) => signals.robots.agents[token]?.crawlDelay).filter(
    (value): value is number => typeof value === "number",
  );
  if (delays.some((value) => value >= 10)) score -= 12;
  if (signals.http.challenge) score -= 25;
  if (!signals.http.securityHeaders.length) score -= 4;
  if (!signals.robots.present) score -= 6;
  return clampScore(score);
}

function probeForToken(token: string, signals: ScanSignals) {
  return Object.values(signals.probes ?? {}).find((probe) => probe.name === token || probe.id === token.toLowerCase()) ?? null;
}

function isTrainingAgent(agentId: string, token: string): boolean {
  return (
    (TRAINING_AGENT_TOKENS as readonly string[]).includes(token) ||
    agentId === "gptbot" ||
    agentId === "claudebot" ||
    agentId === "google-extended" ||
    agentId === "ccbot" ||
    agentId === "meta-externalagent" ||
    agentId === "bytespider"
  );
}

function buildAgentReport(agentId: string, signals: ScanSignals): AgentReport {
  const agent = AGENTS.find((item) => item.id === agentId)!;
  const robotsToken = agent.userAgents[0] ?? agent.name;
  const robots = agent.userAgents[0]
    ? signals.robots.agents[agent.userAgents[0]] ?? signals.robots.agents[agent.id] ?? null
    : null;
  const declaredPolicy = agent.userAgents[0] ? declaredPolicyFor(agent.userAgents[0], signals) : "Unspecified";
  const probe = signals.probes?.[agent.id] ?? (agent.userAgents[0] ? probeForToken(agent.userAgents[0], signals) : null);
  const observedHttp: ObservedHttp | null = probe?.observedHttp ?? null;
  const enforcementGap = Boolean(probe?.enforcementGap);
  const training = isTrainingAgent(agent.id, robotsToken);
  const works: string[] = [];
  const fails: string[] = [];
  const recommendations: string[] = [];
  let blockedAt: string | null = null;
  let status: AgentStatus = "Works";

  if (signals.http.status >= 400 || signals.http.challenge) {
    status = "Blocked";
    blockedAt = signals.http.challenge
      ? `Bot protection or challenge at ${signals.http.finalUrl} (HTTP ${signals.http.status})`
      : `HTTP ${signals.http.status} at ${signals.http.finalUrl}`;
    fails.push(blockedAt);
    recommendations.push("Allow reputable AI user-agents through the WAF or challenge page for public content.");
  } else if (signals.http.status >= 200 && signals.http.status < 400) {
    works.push(`Homepage responded with HTTP ${signals.http.status}.`);
  }

  if (agent.kind !== "browser") {
    if (declaredPolicy === "Blocked" || (robots && !robots.allowed)) {
      status = "Blocked";
      blockedAt = robots && !robots.allowed
        ? `robots.txt ${robots.matchedRule ?? "Disallow"} for ${robots.userAgent} (${robots.group} group)`
        : `Declared policy blocks ${agent.userAgents[0]}.`;
      fails.push(blockedAt);
      if (training) {
        recommendations.push(
          "Blocking AI training crawlers is a valid policy and does not reduce the readiness score. Search and user agents are scored separately.",
        );
      } else {
        recommendations.push(`Update robots.txt or Content-Signal rules if you want ${agent.userAgents[0]} to read public paths.`);
      }
    } else if (robots?.allowed) {
      works.push(
        robots.matchedRule
          ? `robots.txt allows ${robots.userAgent} via ${robots.matchedRule}.`
          : `robots.txt does not disallow ${robots.userAgent}.`,
      );
    } else if (!signals.robots.present) {
      works.push("No robots.txt was found, so crawlers default to allowed.");
    }

    if (robots?.crawlDelay && robots.crawlDelay >= 5) {
      if (status === "Works") status = "Partial";
      fails.push(`Crawl-delay of ${robots.crawlDelay}s slows automated access.`);
      recommendations.push("Lower crawl-delay for AI agents if you want timely indexing.");
    }
  } else {
    works.push("Headless browser agents typically ignore robots.txt and execute JavaScript.");
    if (signals.html?.jsShell) {
      works.push("JavaScript rendering can recover content from a client-side shell.");
    }
  }

  if (agent.kind !== "browser" && signals.html?.jsShell) {
    if (status === "Works") status = "Partial";
    fails.push("The homepage looks like a JavaScript shell with little server-rendered text.");
    recommendations.push("Server-render primary content so crawlers that do not execute JavaScript can read it.");
  } else if (signals.html && signals.html.textLength > 250) {
    works.push(`Server-rendered text is available (${signals.html.textLength} characters).`);
  }

  if (signals.html && signals.html.landmarks.length < 2) {
    if (status === "Works") status = "Partial";
    fails.push("Few semantic landmarks were found (header, nav, main, footer).");
    recommendations.push("Add semantic HTML landmarks so agents can navigate the page structure.");
  } else if (signals.html?.landmarks.length) {
    works.push(`Semantic landmarks found: ${signals.html.landmarks.join(", ")}.`);
  }

  if (!signals.html?.jsonLdCount && !signals.html?.openGraph.length) {
    if (status === "Works") status = "Partial";
    fails.push("No JSON-LD or OpenGraph metadata was detected.");
    recommendations.push("Add Schema.org JSON-LD and OpenGraph tags for machine-readable page meaning.");
  } else if (signals.html?.jsonLdCount) {
    works.push(`JSON-LD types: ${signals.html.jsonLdTypes.join(", ") || "present"}.`);
  }

  const robotsTag = (signals.http.xRobotsTag || "").toLowerCase();
  if (robotsTag.includes("noai") || robotsTag.includes("noindex")) {
    if (status === "Works") status = "Partial";
    fails.push(`X-Robots-Tag restricts indexing or AI use: ${signals.http.xRobotsTag}`);
    recommendations.push("Review X-Robots-Tag if you want AI agents to use this content.");
    blockedAt = blockedAt ?? `X-Robots-Tag: ${signals.http.xRobotsTag}`;
  }

  if (agent.kind === "browser" && signals.html && signals.html.unlabeledControls > 6) {
    if (status === "Works") status = "Partial";
    fails.push(`${signals.html.unlabeledControls} interactive controls lack accessible names.`);
    recommendations.push("Give buttons, inputs, and icon controls accessible names.");
  }

  if (observedHttp) {
    works.push(
      `Live ${agent.name} probe returned HTTP ${observedHttp.status}${observedHttp.challenge ? " with a challenge" : ""}.`,
    );
    if (observedHttp.blocked && status !== "Blocked") {
      status = "Partial";
      fails.push(`Live User-Agent probe did not receive a clean HTTP 200 for ${agent.name}.`);
    }
    if (probe?.parityVerdict === "soft_blocked") {
      if (status !== "Blocked") status = "Partial";
      fails.push(probe.similarityPct != null
        ? `Soft block or cloaking detected (${probe.similarityPct}% content parity vs. the human browser).`
        : "Soft block or cloaking detected versus the human browser.");
      recommendations.push("Serve the same public page to reputable AI assistants that regular visitors receive.");
    } else if (probe?.parityVerdict === "degraded_partial") {
      if (status === "Works") status = "Partial";
      fails.push("The assistant received a thinner or different page than a regular browser.");
    } else if (probe?.parityVerdict === "identical" && probe.similarityPct != null) {
      works.push(`Content parity with the human browser is ${probe.similarityPct}%.`);
    }
  }
  if (enforcementGap) {
    fails.push(
      "Declared blocked in robots.txt, but server returned HTTP 200 to this User-Agent — declarative only, not enforced at edge/WAF.",
    );
  }

  if (signals.llms.llmsTxt.present) {
    works.push("llms.txt is present as an optional agent protocol.");
  }

  if (status === "Works" && fails.length) status = "Partial";
  if (!recommendations.length && status !== "Works") {
    recommendations.push("Re-scan after publishing crawl rules, server-rendered content, and structured metadata.");
  }

  const summary =
    status === "Blocked"
      ? blockedAt || `${agent.name} is blocked from reading this site.`
      : status === "Partial"
        ? `${agent.name} can reach the site, with gaps that reduce reliability.`
        : `${agent.name} can likely access and read the public page.`;

  return {
    id: agent.id,
    name: agent.name,
    vendor: agent.vendor,
    userAgents: agent.userAgents,
    status,
    summary,
    works,
    fails,
    blockedAt,
    recommendations: [...new Set(recommendations)].slice(0, 6),
    robots,
    declaredPolicy,
    observedHttp,
    enforcementGap,
    probeUserAgent: probe?.userAgent ?? null,
  };
}

function buildHighlights(
  signals: ScanSignals,
  agents: AgentReport[],
  overallScore: number,
  cloudflare: CloudflareReport,
): string[] {
  const highlights: string[] = [];
  highlights.push(`Overall agent readiness is ${overallScore}/100.`);
  if (signals.http.challenge) {
    highlights.push("A bot wall, CAPTCHA, or WAF challenge was detected on the homepage.");
  } else {
    highlights.push(`Homepage returned HTTP ${signals.http.status} in ${signals.http.latencyMs} ms.`);
  }
  if (signals.robots.present) {
    const blockedAccess = agents
      .filter((agent) => (ACCESS_AGENT_TOKENS as readonly string[]).includes(agent.userAgents[0]) && agent.declaredPolicy === "Blocked")
      .map((agent) => agent.name);
    const blockedTraining = agents
      .filter((agent) => isTrainingAgent(agent.id, agent.userAgents[0]) && agent.declaredPolicy === "Blocked")
      .map((agent) => agent.name);
    highlights.push(
      blockedAccess.length
        ? `Declared policy blocks search or user agents: ${blockedAccess.join(", ")}.`
        : "Declared policy allows the search and user agents checked.",
    );
    if (blockedTraining.length) {
      highlights.push(`Training crawlers blocked by declared policy: ${blockedTraining.join(", ")}. This does not reduce the readiness score.`);
    }
  } else {
    highlights.push("No robots.txt was found.");
  }
  highlights.push(
    signals.llms.llmsTxt.present
      ? "Optional protocol llms.txt is published."
      : "Optional agent protocols such as llms.txt are not required for the core score.",
  );
  const gaps = agents.filter((agent) => agent.enforcementGap).map((agent) => agent.name);
  if (gaps.length) {
    highlights.push(`Declarative-only blocks detected for ${gaps.join(", ")}: robots.txt says blocked, live probe returned HTTP 200.`);
  }
  if (signals.reliability?.softBlockDetected) {
    highlights.push("AI assistants received a different or blocked page than a regular browser.");
  }
  if (signals.reliability?.repeatIssueDetected) {
    highlights.push("Repeat visits did not stay consistent for the browser or assistant probe.");
  }
  if (signals.reliability?.markdownOrMcpDetected) {
    highlights.push("AI-ready Markdown or MCP surfaces were detected.");
  }
  if (signals.html?.jsShell) highlights.push("The HTML looks like a JavaScript shell with little server-rendered text.");
  else if (signals.html) highlights.push("The homepage includes server-rendered text agents can read.");
  highlights.push(...cloudflareHighlights(cloudflare));
  return highlights.slice(0, 12);
}
