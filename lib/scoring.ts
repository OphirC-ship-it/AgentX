import { AGENTS } from "@/lib/agents";
import { buildCloudflareReport, cloudflareHighlights, toCloudflareTeaser } from "@/lib/cloudflare";
import { mergeContentSignals } from "@/lib/content-signal";
import type {
  AgentReport,
  AgentStatus,
  CloudflareReport,
  ScanSignals,
  SubScores,
  TeaserScan,
  ScanRecord,
} from "@/lib/types";

export function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function scoreSignals(signals: ScanSignals): {
  overallScore: number;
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
    subScores.access * 0.3 +
      subScores.readability * 0.25 +
      subScores.metadata * 0.2 +
      subScores.discovery * 0.1 +
      subScores.policy * 0.15,
  );
  if (signals.http.challenge || signals.http.status >= 400) {
    overallScore = Math.min(overallScore, 39);
  }

  const agents = AGENTS.map((agent) => buildAgentReport(agent.id, signals));
  const cloudflare = buildCloudflareReport(signals);
  const highlights = buildHighlights(signals, agents, overallScore, cloudflare);
  return { overallScore, subScores, highlights, agents, cloudflare };
}

export function toTeaser(scan: ScanRecord): TeaserScan {
  return {
    id: scan.id,
    url: scan.url,
    createdAt: scan.createdAt,
    latencyMs: scan.latencyMs,
    status: scan.status,
    error: scan.error,
    overallScore: scan.overallScore,
    subScores: scan.subScores,
    highlights: scan.highlights,
    agents: scan.agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      status: agent.status,
      summary: agent.summary,
    })),
    cloudflare: scan.cloudflare ? toCloudflareTeaser(scan.cloudflare) : undefined,
    locked: true,
  };
}

function scoreAccess(signals: ScanSignals): number {
  let score = 100;
  const { http, robots } = signals;
  if (http.status >= 400) score -= 45;
  if (http.status === 0) score -= 60;
  if (http.challenge) score -= 40;
  if (!robots.present) score -= 8;
  const gpt = robots.agents.GPTBot;
  if (gpt && !gpt.allowed) score -= 18;
  const wildcardBlocked = Object.values(robots.agents).filter((item) => !item.allowed).length;
  score -= Math.min(24, wildcardBlocked * 3);
  if (http.status >= 200 && http.status < 300 && !http.challenge) score += 0;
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
  if (signals.discovery.sitemap.present) score += 14;
  if (signals.llms.llmsTxt.present) score += 12;
  if (signals.llms.llmsTxt.structured) score += 8;
  if (signals.llms.llmsFullTxt.present) score += 4;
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
  let score = 88;
  const robotsTag = (signals.http.xRobotsTag || "").toLowerCase();
  if (robotsTag.includes("noindex") || robotsTag.includes("none")) score -= 25;
  if (robotsTag.includes("noai") || robotsTag.includes("noimageai")) score -= 30;
  const contentSignal = mergeContentSignals(signals.robots.rawPreview, signals.http.contentSignal);
  if (contentSignal.aiTrain === "no" || contentSignal.aiInput === "no" || contentSignal.search === "no") score -= 18;
  if (contentSignal.use === "immediate") score -= 8;
  if (signals.robots.agents["__usage_ai-training"] && !signals.robots.agents["__usage_ai-training"].allowed) score -= 10;
  if (signals.cloudflare?.botPreferenceSync.detected) score += 4;
  const delays = Object.values(signals.robots.agents)
    .map((item) => item.crawlDelay)
    .filter((value): value is number => typeof value === "number");
  if (delays.some((value) => value >= 10)) score -= 12;
  if (signals.http.challenge) score -= 25;
  if (!signals.http.securityHeaders.length) score -= 4;
  return clampScore(score);
}

function buildAgentReport(agentId: string, signals: ScanSignals): AgentReport {
  const agent = AGENTS.find((item) => item.id === agentId)!;
  const robots = signals.robots.agents[agent.userAgents[0]] ?? signals.robots.agents[agent.id] ?? null;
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
    if (robots && !robots.allowed) {
      status = "Blocked";
      blockedAt = `robots.txt ${robots.matchedRule ?? "Disallow"} for ${robots.userAgent} (${robots.group} group)`;
      fails.push(blockedAt);
      recommendations.push(`Update robots.txt to Allow ${agent.userAgents[0]} on public paths if you want this agent to read the site.`);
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

  if (!signals.llms.llmsTxt.present) {
    recommendations.push("Publish /llms.txt with a short site summary and links to key pages.");
  } else {
    works.push("llms.txt is present.");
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
    const blocked = agents.filter((agent) => agent.robots && !agent.robots.allowed).map((agent) => agent.name);
    highlights.push(
      blocked.length
        ? `robots.txt blocks ${blocked.join(", ")}.`
        : "robots.txt does not explicitly block the major AI crawlers checked.",
    );
  } else {
    highlights.push("No robots.txt was found.");
  }
  highlights.push(
    signals.llms.llmsTxt.present
      ? "llms.txt is published."
      : "llms.txt is missing.",
  );
  if (signals.html?.jsShell) highlights.push("The HTML looks like a JavaScript shell with little server-rendered text.");
  else if (signals.html) highlights.push("The homepage includes server-rendered text agents can read.");
  highlights.push(...cloudflareHighlights(cloudflare));
  return highlights.slice(0, 12);
}
