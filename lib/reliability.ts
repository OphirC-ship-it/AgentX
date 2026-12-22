import { declaredPolicyFor } from "@/lib/declared-policy";
import { discoveryDetected, probeAgentDiscovery } from "@/lib/agent-discovery";
import {
  buildDifferentialProbe,
  compactFingerprint,
  fingerprintResponse,
  isMarkdownNative,
} from "@/lib/probe-diff";
import { runRepeatProbes } from "@/lib/repeat-probe";
import type { SafeFetchResult } from "@/lib/safe-fetch";
import { LIVE_UA_PROBES, MARKDOWN_ACCEPT } from "@/lib/ua-probe";
import type {
  DifferentialProbe,
  ReliabilityReport,
  ScanSignals,
  UaProbeResult,
} from "@/lib/types";

export async function buildReliabilityReport(input: {
  origin: string;
  url: string;
  homepage: SafeFetchResult;
  signals: ScanSignals;
  probes: Record<string, UaProbeResult>;
  responses: Record<string, SafeFetchResult | null>;
  markdownResponse: SafeFetchResult | null;
  existing: {
    mcp: SafeFetchResult | null;
    plugin: SafeFetchResult | null;
    agentJson: SafeFetchResult | null;
    llmsTxt: SafeFetchResult | null;
    llmsFullTxt: SafeFetchResult | null;
  };
}): Promise<ReliabilityReport> {
  const baseline = fingerprintResponse(input.homepage);
  const contentSignal = input.signals.http.contentSignal;
  const probes: DifferentialProbe[] = LIVE_UA_PROBES.map((target) => {
    const response = input.responses[target.id] ?? null;
    const declaredPolicy = declaredPolicyFor(target.robotsToken, input.signals);
    return buildDifferentialProbe({
      id: target.id,
      name: target.name,
      role: target.role,
      userAgent: target.userAgent,
      declaredPolicy,
      robotsTxt: declaredPolicy,
      contentSignal,
      xRobotsTag: response?.headers["x-robots-tag"] ?? input.signals.http.xRobotsTag,
      baseline,
      response,
    });
  });

  const markdownNative = isMarkdownNative(input.markdownResponse);
  const markdownProbe = buildDifferentialProbe({
    id: "markdown-negotiation",
    name: "Markdown negotiation",
    role: "markdown",
    userAgent: LIVE_UA_PROBES.find((item) => item.id === "chatgpt-user")!.userAgent,
    declaredPolicy: declaredPolicyFor("ChatGPT-User", input.signals),
    robotsTxt: declaredPolicyFor("ChatGPT-User", input.signals),
    contentSignal,
    xRobotsTag: input.markdownResponse?.headers["x-robots-tag"] ?? null,
    baseline,
    response: input.markdownResponse,
    markdownNative,
  });

  const [discovery, repeats] = await Promise.all([
    probeAgentDiscovery({
      origin: input.origin,
      homepage: input.homepage,
      markdownResponse: input.markdownResponse,
      existing: input.existing,
    }),
    runRepeatProbes({
      url: input.url,
      browserVisit1: input.homepage,
      agentVisit1: input.responses["chatgpt-user"] ?? input.responses["claude-user"] ?? null,
    }),
  ]);

  const softBlockDetected = probes.some((probe) => probe.verdict === "soft_blocked" || probe.verdict === "hard_blocked");
  const degraded = probes.some((probe) => probe.verdict === "degraded_partial");
  const repeatIssueDetected = repeats.some((item) => item.verdict !== "consistent");
  const markdownOrMcpDetected = discoveryDetected(discovery) || markdownNative;
  const executiveSummary = executiveReliabilitySummary({
    softBlockDetected,
    degraded,
    repeatIssueDetected,
    markdownOrMcpDetected,
    repeats,
  });

  return {
    baseline: compactFingerprint(baseline),
    probes,
    markdownProbe: {
      ...markdownProbe,
      userAgent: `${markdownProbe.userAgent} · Accept: ${MARKDOWN_ACCEPT}`,
    },
    discovery,
    repeats,
    executiveSummary,
    markdownOrMcpDetected,
    softBlockDetected: softBlockDetected || degraded,
    repeatIssueDetected,
  };
}

export function attachParityToProbes(
  probes: Record<string, UaProbeResult>,
  reliability: ReliabilityReport,
): Record<string, UaProbeResult> {
  const next = { ...probes };
  for (const diff of reliability.probes) {
    const current = next[diff.id];
    if (!current) continue;
    next[diff.id] = {
      ...current,
      parityVerdict: diff.verdict,
      similarityPct: diff.similarityPct,
      observedHttp: {
        ...current.observedHttp,
        blocked:
          current.observedHttp.blocked ||
          diff.verdict === "soft_blocked" ||
          diff.verdict === "hard_blocked",
        challenge: current.observedHttp.challenge || diff.verdict === "soft_blocked",
        matchesBaseline: diff.verdict === "identical" || diff.verdict === "markdown_native",
      },
    };
  }
  return next;
}

export function executiveReliabilitySummary(input: {
  softBlockDetected: boolean;
  degraded: boolean;
  repeatIssueDetected: boolean;
  markdownOrMcpDetected: boolean;
  repeats: ReliabilityReport["repeats"];
}): string {
  if (input.softBlockDetected || input.degraded) {
    return "AI assistants receive a different or blocked page than regular visitors.";
  }
  if (input.repeats.some((item) => item.verdict === "rate_limited_second_hit")) {
    return "The site blocks assistants on repeat visits.";
  }
  if (input.repeatIssueDetected) {
    return "Repeat visits did not return the same page each time.";
  }
  return "Verified across human browser and AI assistants. Consistent on repeat visits. Same content served.";
}
