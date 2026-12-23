import type { AgentComparison, ComparisonVerdict, LogAnalysis, ScanLogComparison } from "@/lib/cdn-logs/types";
import type { ScanRecord } from "@/lib/types";

export function compareScanToLogs(scan: ScanRecord, analysis: LogAnalysis, analysisId: string): ScanLogComparison {
  const agents: AgentComparison[] = scan.agents.map((agent) => {
    const log = analysis.agents.find((item) => item.scanAgentId === agent.id || item.name.toLowerCase() === agent.name.toLowerCase());
    const scanStatus = agent.observedHttp?.status ?? null;
    const scanBlocked = agent.observedHttp ? agent.observedHttp.blocked || (scanStatus != null && scanStatus >= 300) : agent.status === "Blocked";
    const scanChallenge = agent.observedHttp?.challenge ?? null;
    const scanPredicted = describeScan(agent.status, scanStatus, scanBlocked, scanChallenge);

    if (!log || log.requests === 0) {
      return {
        agentId: agent.id,
        agentName: agent.name,
        scanPredicted,
        scanStatus,
        scanBlocked,
        scanChallenge,
        logsObserved: "This visitor name did not appear in the uploaded sample.",
        logRequests: 0,
        logDominantStatus: null,
        verdict: "cant_confirm" as const,
        note: "The scan tested this visitor, but the log sample never saw it.",
      };
    }

    const logsBlocked = log.blockedSharePct >= 60 || (log.dominantStatus != null && log.dominantStatus >= 400);
    const logsAllowed = log.allowedSharePct >= 60;
    const logsObserved = `${log.requests} requests, mostly HTTP ${log.dominantStatus ?? "unknown"} (${log.allowedSharePct}% allowed, ${log.blockedSharePct}% blocked).`;
    let verdict: ComparisonVerdict = "cant_confirm";
    let note = "The logs are mixed, so this visitor cannot be confirmed either way.";
    if (scanBlocked && logsBlocked) {
      verdict = "match";
      note = "The scan and the logs both show this visitor being stopped.";
    } else if (!scanBlocked && logsAllowed) {
      verdict = "match";
      note = "The scan and the logs both show this visitor getting through.";
    } else if (scanBlocked && logsAllowed) {
      verdict = "mismatch";
      note = "The scan thought this visitor was stopped, but the logs show it getting through.";
    } else if (!scanBlocked && logsBlocked) {
      verdict = "mismatch";
      note = "The scan thought this visitor could enter, but the logs show it being stopped.";
    }

    return {
      agentId: agent.id,
      agentName: agent.name,
      scanPredicted,
      scanStatus,
      scanBlocked,
      scanChallenge,
      logsObserved,
      logRequests: log.requests,
      logDominantStatus: log.dominantStatus,
      verdict,
      note,
    };
  });

  const matches = agents.filter((item) => item.verdict === "match").length;
  const mismatches = agents.filter((item) => item.verdict === "mismatch").length;
  const unconfirmed = agents.filter((item) => item.verdict === "cant_confirm").length;
  const decided = matches + mismatches;
  const trustScore = decided ? Math.round((matches / decided) * 100) : 40;
  const trustVerdict = trustScore >= 80 && mismatches === 0 ? "high" : trustScore >= 55 ? "medium" : "low";
  const bottomLine =
    trustVerdict === "high"
      ? "The live scan and the real traffic tell the same story. You can trust this picture."
      : trustVerdict === "medium"
        ? "The scan and the logs mostly agree, with a few gaps or mixed visitors."
        : "The scan and the logs disagree in important places. Treat the scan as a clue, not the full truth.";

  return {
    scanId: scan.id,
    scanCreatedAt: scan.createdAt,
    analysisId,
    agents,
    matches,
    mismatches,
    unconfirmed,
    trustScore,
    trustVerdict,
    bottomLine,
  };
}

function describeScan(
  status: string,
  httpStatus: number | null,
  blocked: boolean | null,
  challenge: boolean | null,
): string {
  if (httpStatus === 0) return "The scan could not finish this visit (HTTP 0).";
  if (challenge) return `The scan saw a challenge page (HTTP ${httpStatus ?? "?"}).`;
  if (blocked || (httpStatus != null && httpStatus >= 400)) return `The scan saw a block (HTTP ${httpStatus ?? "?"}).`;
  if (httpStatus != null && httpStatus >= 300) return `The scan saw a redirect (HTTP ${httpStatus}).`;
  if (httpStatus != null) return `The scan saw HTTP ${httpStatus} and marked the visitor ${status}.`;
  return `The scan marked this visitor ${status}.`;
}
