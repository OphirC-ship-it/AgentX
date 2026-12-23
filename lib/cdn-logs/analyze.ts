import { classifyUserAgent, pathKind } from "@/lib/cdn-logs/classify";
import type { AgentGroup, AgentLogStats, CountMap, LogAnalysis, NormalizedLogRow, SuspiciousItem } from "@/lib/cdn-logs/types";
import { LIVE_UA_PROBES } from "@/lib/ua-identities";

export function analyzeLogRows(rows: NormalizedLogRow[]): LogAnalysis {
  const times = rows
    .map((row) => (row.datetime ? Date.parse(row.datetime) : NaN))
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  const startedAt = times.length ? new Date(times[0]).toISOString() : null;
  const endedAt = times.length ? new Date(times[times.length - 1]).toISOString() : null;
  const spanMs = times.length ? times[times.length - 1] - times[0] : null;

  const byAgent = new Map<string, { stats: AgentLogStats; paths: CountMap }>();
  const groups = new Map<AgentGroup, number>();
  const actions: CountMap = {};
  const statuses: CountMap = {};
  const cache: CountMap = {};
  const paths: CountMap = {};
  const hosts = new Set<string>();
  let malformed = 0;
  let blockedBrowsers = 0;
  let browserRequests = 0;
  let spoofed = 0;
  let emptyUa = 0;

  for (const row of rows) {
    const classified = classifyUserAgent(row.userAgent);
    groups.set(classified.group, (groups.get(classified.group) ?? 0) + 1);
    bump(actions, row.securityAction || "unknown");
    bump(statuses, row.status == null ? "unknown" : String(row.status));
    bump(cache, row.cacheStatus || "unknown");
    bump(paths, row.path || "/");
    if (row.host) hosts.add(row.host.replace(/^www\./, ""));

    const current = byAgent.get(classified.name) ?? {
      stats: {
        name: classified.name,
        group: classified.group,
        company: classified.company,
        scanAgentId: classified.scanAgentId,
        requests: 0,
        sharePct: 0,
        actions: {},
        statuses: {},
        cache: {},
        methods: {},
        topPaths: [],
        dominantStatus: null,
        blockedSharePct: 0,
        allowedSharePct: 0,
      },
      paths: {},
    };
    current.stats.requests += 1;
    bump(current.stats.actions, row.securityAction || "unknown");
    bump(current.stats.statuses, row.status == null ? "unknown" : String(row.status));
    bump(current.stats.cache, row.cacheStatus || "unknown");
    bump(current.stats.methods, row.method || "GET");
    bump(current.paths, row.path || "/");
    byAgent.set(classified.name, current);

    if (pathKind(row.path) === "malformed") malformed += 1;
    if (classified.group === "normal_browser") {
      browserRequests += 1;
      if (isBlocked(row)) blockedBrowsers += 1;
    }
    if (classified.group === "spoofed_browser") spoofed += 1;
    if (classified.group === "empty") emptyUa += 1;
  }

  const agents = [...byAgent.values()]
    .map(({ stats, paths: agentPaths }) => {
      const blocked = Object.entries(stats.statuses).reduce((sum, [status, count]) => {
        const code = Number(status);
        return sum + (code >= 400 || code === 0 ? count : 0);
      }, 0);
      const allowed = Object.entries(stats.statuses).reduce((sum, [status, count]) => {
        const code = Number(status);
        return sum + (code >= 200 && code < 400 ? count : 0);
      }, 0);
      return {
        ...stats,
        sharePct: pct(stats.requests, rows.length),
        topPaths: topEntries(agentPaths, 5).map(([path, count]) => ({ path, count })),
        dominantStatus: dominantStatus(stats.statuses),
        blockedSharePct: pct(blocked, stats.requests),
        allowedSharePct: pct(allowed, stats.requests),
      };
    })
    .sort((a, b) => b.requests - a.requests);

  const seenScanIds = new Set(agents.map((agent) => agent.scanAgentId).filter(Boolean));
  const unseenScanAgents = LIVE_UA_PROBES.filter((probe) => !seenScanIds.has(probe.id)).map((probe) => probe.name);

  const suspicious: SuspiciousItem[] = [];
  if (malformed) {
    suspicious.push({
      kind: "malformed",
      title: "Broken page addresses",
      detail: "Some requests pasted image size lists into the address. Those are broken requests, not real readers.",
      count: malformed,
    });
  }
  if (blockedBrowsers) {
    suspicious.push({
      kind: "false_positive",
      title: "Browser-looking visits that were blocked",
      detail: "Some visits looked like ordinary browsers and still got a block. A few of those may be real readers.",
      count: blockedBrowsers,
    });
  }
  if (spoofed) {
    suspicious.push({
      kind: "spoofed",
      title: "Fake or outdated browsers",
      detail: "These visits used old or incomplete browser names that real phones and computers rarely send.",
      count: spoofed,
    });
  }
  if (emptyUa) {
    suspicious.push({
      kind: "empty_ua",
      title: "Visits with no name",
      detail: "A few requests arrived with no visitor name at all.",
      count: emptyUa,
    });
  }

  const blockedShare = pct(
    rows.filter((row) => isBlocked(row)).length,
    rows.length,
  );
  const score = Math.max(0, Math.min(100, Math.round(100 - blockedShare * 0.6 - (browserRequests ? (blockedBrowsers / browserRequests) * 20 : 0))));

  return {
    sampleSize: rows.length,
    startedAt,
    endedAt,
    spanMs,
    spanLabel: formatSpan(spanMs),
    caveat: sampleCaveat(rows.length, spanMs),
    hosts: [...hosts],
    groups: [...groups.entries()]
      .map(([group, requests]) => ({ group, requests, sharePct: pct(requests, rows.length) }))
      .sort((a, b) => b.requests - a.requests),
    agents,
    actions,
    statuses,
    cache,
    topPaths: topEntries(paths, 8).map(([path, count]) => ({ path, count })),
    suspicious,
    unseenScanAgents,
    score,
  };
}

function isBlocked(row: NormalizedLogRow): boolean {
  const action = row.securityAction.toLowerCase();
  return action === "block" || action === "challenge" || (row.status != null && row.status >= 400);
}

function bump(map: CountMap, key: string): void {
  map[key] = (map[key] ?? 0) + 1;
}

function pct(part: number, total: number): number {
  if (!total) return 0;
  return Math.round((part / total) * 1000) / 10;
}

function topEntries(map: CountMap, limit: number): Array<[string, number]> {
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
}

function dominantStatus(map: CountMap): number | null {
  const top = topEntries(map, 1)[0];
  if (!top) return null;
  const value = Number(top[0]);
  return Number.isFinite(value) ? value : null;
}

function formatSpan(spanMs: number | null): string {
  if (spanMs == null) return "unknown time span";
  const minutes = Math.max(1, Math.round(spanMs / 60000));
  if (minutes < 120) return `${minutes} minutes`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hours`;
  return `${Math.round(hours / 24)} days`;
}

function sampleCaveat(sampleSize: number, spanMs: number | null): string {
  const span = formatSpan(spanMs);
  if (sampleSize < 200) {
    return `This is a small sample of ${sampleSize} requests over ${span}. Treat it as a snapshot, not a full day of traffic.`;
  }
  if (spanMs != null && spanMs < 30 * 60 * 1000) {
    return `These ${sampleSize} requests cover only ${span}. A short window can miss quieter assistants.`;
  }
  return `These ${sampleSize} requests cover ${span}. Use them as a real-traffic check beside the live scan.`;
}
