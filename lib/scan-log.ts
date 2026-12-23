import { csvSafeCell } from "@/lib/http-security";
import type { CloudflareReport, ScanRecord } from "@/lib/types";

export const SCAN_LOG_LIMIT = 500;
export const SCAN_LOG_STORAGE_KEY = "agentx_scan_logs_v1";

export type ScanLogStatus = "completed" | "error";
export type ScanLogStorageMode = "firestore" | "upstash" | "blob" | "ephemeral-file";

export type ScanLogPolicies = {
  search: string | null;
  training: string | null;
  agents: string | null;
};

export type ScanLogPersonalAgents = {
  "Claude Duet": string | null;
  dots: string | null;
  "Gemini Tasks": string | null;
  Muse: string | null;
  Instinct: string | null;
};

export type ScanLogEntry = {
  id: string;
  createdAt: string;
  targetUrl: string;
  hostname: string;
  status: ScanLogStatus;
  errorMessage: string | null;
  durationMs: number;
  score: number | null;
  grade: string | null;
  cloudflareDetected: boolean;
  botPreferenceSync: boolean;
  policies: ScanLogPolicies;
  personalAgents: ScanLogPersonalAgents;
  result: ScanRecord | null;
  scanToken: string | null;
  userEmail: string | null;
};

export type ScanLogQuery = {
  q?: string | null;
  status?: string | null;
  limit?: number | null;
  includeResult?: boolean;
};

const PERSONAL_AGENT_NAMES = ["Claude Duet", "dots", "Gemini Tasks", "Muse", "Instinct"] as const;

export function gradeForScore(score: number | null | undefined): string | null {
  if (score == null || Number.isNaN(score)) return null;
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

export function hostnameFromUrl(value: string): string {
  try {
    return new URL(value).hostname;
  } catch {
    return "";
  }
}

export function emptyPolicies(): ScanLogPolicies {
  return { search: null, training: null, agents: null };
}

export function emptyPersonalAgents(): ScanLogPersonalAgents {
  return {
    "Claude Duet": null,
    dots: null,
    "Gemini Tasks": null,
    Muse: null,
    Instinct: null,
  };
}

export function summarizeCloudflare(report: CloudflareReport | undefined): {
  cloudflareDetected: boolean;
  botPreferenceSync: boolean;
  policies: ScanLogPolicies;
  personalAgents: ScanLogPersonalAgents;
} {
  const policies = emptyPolicies();
  const personalAgents = emptyPersonalAgents();
  if (!report) {
    return { cloudflareDetected: false, botPreferenceSync: false, policies, personalAgents };
  }
  for (const category of report.categories) {
    if (category.id === "search" || category.id === "training" || category.id === "agents") {
      policies[category.id] = category.policy;
    }
  }
  for (const agent of report.personalAgents) {
    if ((PERSONAL_AGENT_NAMES as readonly string[]).includes(agent.name)) {
      personalAgents[agent.name as keyof ScanLogPersonalAgents] = agent.status;
    }
  }
  return {
    cloudflareDetected: report.detected,
    botPreferenceSync: report.botPreferenceSync,
    policies,
    personalAgents,
  };
}

export function buildScanLogEntry(input: {
  id?: string;
  createdAt?: string;
  targetUrl: string;
  status: ScanLogStatus;
  errorMessage?: string | null;
  durationMs: number;
  result?: ScanRecord | null;
  scanToken?: string | null;
  userEmail?: string | null;
}): ScanLogEntry {
  const result = input.result ?? null;
  const summary = summarizeCloudflare(result?.cloudflare);
  const score = result && input.status === "completed" ? result.overallScore : result?.overallScore ?? null;
  return {
    id: input.id || result?.id || crypto.randomUUID(),
    createdAt: input.createdAt || result?.createdAt || new Date().toISOString(),
    targetUrl: result?.url || input.targetUrl,
    hostname: hostnameFromUrl(result?.url || input.targetUrl),
    status: input.status,
    errorMessage: input.errorMessage ?? result?.error ?? null,
    durationMs: input.durationMs,
    score: input.status === "error" && !result ? null : score,
    grade: input.status === "error" && !result ? null : gradeForScore(score),
    cloudflareDetected: summary.cloudflareDetected,
    botPreferenceSync: summary.botPreferenceSync,
    policies: summary.policies,
    personalAgents: summary.personalAgents,
    result,
    scanToken: input.scanToken ?? null,
    userEmail: input.userEmail ?? null,
  };
}

export function scanLogFromRecord(
  scan: ScanRecord,
  scanToken: string | null,
  durationMs = scan.latencyMs,
  userEmail: string | null = null,
): ScanLogEntry {
  return buildScanLogEntry({
    id: scan.id,
    createdAt: scan.createdAt,
    targetUrl: scan.url,
    status: scan.status === "error" ? "error" : "completed",
    errorMessage: scan.error,
    durationMs,
    result: scan,
    scanToken,
    userEmail,
  });
}

export function filterScanLogs(entries: ScanLogEntry[], query: ScanLogQuery): ScanLogEntry[] {
  const q = query.q?.trim().toLowerCase() ?? "";
  const status = query.status === "completed" || query.status === "error" ? query.status : null;
  const limit = clampLimit(query.limit);
  return entries
    .filter((entry) => {
      if (status && entry.status !== status) return false;
      if (!q) return true;
      return (
        entry.targetUrl.toLowerCase().includes(q) ||
        entry.hostname.toLowerCase().includes(q) ||
        (entry.userEmail || "").toLowerCase().includes(q)
      );
    })
    .slice(0, limit)
    .map((entry) => (query.includeResult ? entry : stripResult(entry)));
}

export function stripResult(entry: ScanLogEntry): ScanLogEntry {
  return { ...entry, result: null };
}

export function redactScanLogDiagnostics(entry: ScanLogEntry, signedIn: boolean): ScanLogEntry {
  if (signedIn || !entry.result) return entry;
  return { ...entry, result: { ...entry.result, diagnostics: null } };
}

export function redactScanLogForViewer(
  entry: ScanLogEntry,
  viewer: boolean | { signedIn?: boolean; email?: string | null; revealSecrets?: boolean } = false,
): ScanLogEntry {
  const signedIn = typeof viewer === "boolean" ? viewer : Boolean(viewer.signedIn || viewer.email);
  const email = typeof viewer === "boolean" ? null : viewer.email ?? null;
  const revealSecrets = typeof viewer === "boolean" ? viewer : Boolean(viewer.revealSecrets);
  const ownsLog = Boolean(email && entry.userEmail && email.toLowerCase() === entry.userEmail.toLowerCase());
  const redacted = redactScanLogDiagnostics(entry, signedIn || revealSecrets);
  if (revealSecrets || ownsLog) return redacted;
  return {
    ...redacted,
    scanToken: null,
    userEmail: null,
    result: redacted.result
      ? { ...redacted.result, requesterIp: null, diagnostics: signedIn ? redacted.result.diagnostics ?? null : null }
      : null,
  };
}

export function clampLimit(limit: number | null | undefined, fallback = 100): number {
  if (limit == null || Number.isNaN(limit)) return fallback;
  return Math.max(1, Math.min(SCAN_LOG_LIMIT, Math.floor(limit)));
}

export function mergeScanLogs(...groups: ScanLogEntry[][]): ScanLogEntry[] {
  const merged = new Map<string, ScanLogEntry>();
  for (const group of groups) {
    for (const entry of group) {
      if (!entry?.id) continue;
      const current = merged.get(entry.id);
      if (!current) {
        merged.set(entry.id, entry);
        continue;
      }
      merged.set(entry.id, {
        ...current,
        ...entry,
        result: entry.result ?? current.result,
        scanToken: entry.scanToken ?? current.scanToken,
        errorMessage: entry.errorMessage ?? current.errorMessage,
        userEmail: entry.userEmail ?? current.userEmail ?? null,
      });
    }
  }
  return [...merged.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function scanLogsToCsv(entries: ScanLogEntry[]): string {
  const headers = [
    "id",
    "createdAt",
    "targetUrl",
    "hostname",
    "status",
    "errorMessage",
    "durationMs",
    "score",
    "grade",
    "cloudflareDetected",
    "botPreferenceSync",
    "search",
    "training",
    "agents",
    "Claude Duet",
    "dots",
    "Gemini Tasks",
    "Muse",
    "Instinct",
    "userEmail",
  ];
  const rows = entries.map((entry) =>
    [
      entry.id,
      entry.createdAt,
      entry.targetUrl,
      entry.hostname,
      entry.status,
      entry.errorMessage ?? "",
      String(entry.durationMs),
      entry.score == null ? "" : String(entry.score),
      entry.grade ?? "",
      String(entry.cloudflareDetected),
      String(entry.botPreferenceSync),
      entry.policies.search ?? "",
      entry.policies.training ?? "",
      entry.policies.agents ?? "",
      entry.personalAgents["Claude Duet"] ?? "",
      entry.personalAgents.dots ?? "",
      entry.personalAgents["Gemini Tasks"] ?? "",
      entry.personalAgents.Muse ?? "",
      entry.personalAgents.Instinct ?? "",
      entry.userEmail ?? "",
    ]
      .map(csvSafeCell)
      .join(","),
  );
  return [headers.join(","), ...rows].join("\n") + "\n";
}

export function summarizeScanLogs(entries: ScanLogEntry[]): {
  total: number;
  averageScore: number | null;
  blockingTraining: number;
  allowingAgents: number;
} {
  const scored = entries.filter((entry) => entry.status === "completed" && entry.score != null);
  const averageScore = scored.length
    ? Math.round(scored.reduce((sum, entry) => sum + (entry.score ?? 0), 0) / scored.length)
    : null;
  return {
    total: entries.length,
    averageScore,
    blockingTraining: entries.filter((entry) => isBlocking(entry.policies.training)).length,
    allowingAgents: entries.filter((entry) => entry.policies.agents === "Allowed").length,
  };
}

function isBlocking(policy: string | null): boolean {
  return policy === "Blocked" || policy === "Disallowed in robots.txt";
}
