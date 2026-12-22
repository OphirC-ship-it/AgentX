import { isAdminEmail } from "@/lib/auth-flags";
import { getSessionFromRequest } from "@/lib/session";
import { listE2E, listQuotas, listScans } from "@/lib/store";

export async function GET(request: Request) {
  const session = getSessionFromRequest(request);
  if (!session) {
    return Response.json({ error: "Sign in to view the admin overview." }, { status: 401 });
  }
  if (!isAdminEmail(session.email)) {
    return Response.json({ error: "Admin access is restricted." }, { status: 403 });
  }

  const [scans, e2eRuns, quotas] = await Promise.all([listScans(40), listE2E(40), listQuotas()]);
  const scanLatencies = scans.map((scan) => scan.latencyMs);
  const e2eLatencies = e2eRuns.map((run) => run.latencyMs);

  return Response.json({
    scans: scans.map((scan) => ({
      id: scan.id,
      url: scan.url,
      createdAt: scan.createdAt,
      latencyMs: scan.latencyMs,
      status: scan.status,
      overallScore: scan.overallScore,
      error: scan.error,
    })),
    e2eRuns: e2eRuns.map((run) => ({
      id: run.id,
      url: run.url,
      flowId: run.flowId,
      createdAt: run.createdAt,
      latencyMs: run.latencyMs,
      status: run.status,
      verdict: run.verdict,
      userEmail: run.userEmail,
    })),
    quotas,
    stats: {
      scanCount: scans.length,
      e2eCount: e2eRuns.length,
      avgScanLatencyMs: average(scanLatencies),
      avgE2ELatencyMs: average(e2eLatencies),
      blockedAgents: scans.reduce(
        (sum, scan) => sum + scan.agents.filter((agent) => agent.status === "Blocked").length,
        0,
      ),
    },
  });
}

function average(values: number[]): number {
  if (!values.length) return 0;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}
