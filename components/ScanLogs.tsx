"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ResultCard } from "@/components/ResultCard";
import { explainOverall, explainPillar } from "@/lib/check-explainers";
import { cacheScan } from "@/lib/scan-cache";
import { scanPath } from "@/lib/scan-path";
import {
  filterScanLogs,
  mergeScanLogs,
  scanLogsToCsv,
  summarizeScanLogs,
  type ScanLogEntry,
  type ScanLogStorageMode,
} from "@/lib/scan-log";
import { readLocalScanLogs } from "@/lib/scan-log-client";
import type { TeaserScan } from "@/lib/types";

type LogsResponse = {
  storageMode: ScanLogStorageMode;
  logs: ScanLogEntry[];
};

export function ScanLogs() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [storageMode, setStorageMode] = useState<ScanLogStorageMode>("ephemeral-file");
  const [logs, setLogs] = useState<ScanLogEntry[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ScanLogEntry | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const local = readLocalScanLogs();
      try {
        const response = await fetch("/api/logs?limit=500&includeResult=true");
        const payload = (await response.json()) as LogsResponse & { error?: string };
        if (!response.ok) throw new Error(payload.error || "Could not load scan logs.");
        if (!cancelled) {
          setStorageMode(payload.storageMode);
          setLogs(mergeScanLogs(payload.logs ?? [], local));
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setLogs(local);
          setError(err instanceof Error ? err.message : "Could not load scan logs.");
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = useMemo(
    () => filterScanLogs(logs, { q: query, status, limit: 500, includeResult: true }),
    [logs, query, status],
  );
  const stats = useMemo(() => summarizeScanLogs(visible), [visible]);

  async function inspect(entry: ScanLogEntry) {
    setCopied(false);
    if (openId === entry.id) {
      setOpenId(null);
      setDetail(null);
      return;
    }
    setOpenId(entry.id);
    if (entry.result) {
      setDetail(entry);
      return;
    }
    try {
      const response = await fetch(`/api/logs/${entry.id}`);
      const payload = (await response.json()) as { log?: ScanLogEntry };
      setDetail(payload.log ?? entry);
    } catch {
      setDetail(entry);
    }
  }

  useEffect(() => {
    if (!detail) return;
    document.getElementById("scan-log-details")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [detail]);

  function openReport(entry: ScanLogEntry) {
    if (entry.scanToken) {
      cacheScan({
        id: entry.id,
        scanToken: entry.scanToken,
        teaser: teaserFromLog(entry),
      });
    }
    router.push(scanPath(entry.id, entry.targetUrl));
  }

  function download(kind: "csv" | "json") {
    const body = kind === "csv" ? scanLogsToCsv(visible) : JSON.stringify({ storageMode, logs: visible }, null, 2);
    const blob = new Blob([body], { type: kind === "csv" ? "text/csv;charset=utf-8" : "application/json" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = kind === "csv" ? "agentx-scan-logs.csv" : "agentx-scan-logs.json";
    link.click();
    URL.revokeObjectURL(href);
  }

  async function copyDetail() {
    if (!detail) return;
    await navigator.clipboard.writeText(JSON.stringify(detail.result ?? detail, null, 2));
    setCopied(true);
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.16em] text-[#22D3EE]">AgentX scan history</p>
        <h1 className="mt-2 text-3xl font-semibold">Scan Logs</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-[#b7c2d4]">
          Every scan is recorded with its score, Cloudflare policy summary, and full result so a report can be reopened later.
        </p>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total Scans" value={String(stats.total)} />
        <Stat label="Average Score" value={stats.averageScore == null ? "—" : String(stats.averageScore)} />
        <Stat label="Blocking Training" value={String(stats.blockingTraining)} />
        <Stat label="Allowing Agents" value={String(stats.allowingAgents)} />
      </section>

      <div className="report-accent flex flex-col gap-3 rounded-2xl border border-[#1E293B] bg-[#0F172A] p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-[#94A3B8]">
          Storage mode: <span className="font-semibold text-[#22D3EE]">{storageMode}</span>
        </p>
        {storageMode === "ephemeral-file" ? (
          <p className="text-xs leading-5 text-[#b7c2d4]">
            Server logs reset on serverless cold starts. Local browser logs are merged automatically. Persistent storage
            activates when UPSTASH_REDIS_REST_URL or BLOB_READ_WRITE_TOKEN is set.
          </p>
        ) : (
          <p className="text-xs leading-5 text-[#b7c2d4]">Persistent scan logs are active for this deployment.</p>
        )}
      </div>

      <section className="card p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row">
          <input
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search URL or domain"
            aria-label="Search scan logs"
          />
          <select
            className="input lg:max-w-48"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="completed">Completed</option>
            <option value="error">Error</option>
          </select>
          <button className="btn btn-ghost whitespace-nowrap" type="button" onClick={() => download("csv")}>
            Export CSV
          </button>
          <button className="btn btn-primary whitespace-nowrap" type="button" onClick={() => download("json")}>
            Export JSON
          </button>
        </div>
        <p className="mt-3 text-xs text-[#b7c2d4]">
          Export uses the filtered list on this page, including scans saved in this browser.
        </p>
      </section>

      {error ? <p className="text-sm text-[#fb7185]">{error}</p> : null}

      {visible.length === 0 ? (
        <section className="card p-6 text-sm text-[#b7c2d4]">
          No scan logs yet. Run a scan from the{" "}
          <Link href="/" className="text-[#22D3EE]">
            homepage
          </Link>{" "}
          and it will appear here.
        </section>
      ) : (
        <>
          <section className="card hidden overflow-x-auto p-5 md:block">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="text-[#b7c2d4]">
                <tr>
                  <th className="pb-3 font-medium">Timestamp</th>
                  <th className="pb-3 font-medium">Target URL / Domain</th>
                  <th className="pb-3 font-medium">Score & Grade</th>
                  <th className="pb-3 font-medium">Policy Summary</th>
                  <th className="pb-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((entry) => (
                  <LogRow
                    key={entry.id}
                    entry={entry}
                    open={openId === entry.id}
                    onOpen={() => openReport(entry)}
                    onInspect={() => void inspect(entry)}
                  />
                ))}
              </tbody>
            </table>
          </section>

          <section className="space-y-3 md:hidden">
            {visible.map((entry) => (
              <article key={entry.id} className="card p-4">
                <p className="text-xs text-[#b7c2d4]">{formatTime(entry.createdAt)}</p>
                <p className="mt-2 break-all font-semibold">{entry.targetUrl || "Unknown URL"}</p>
                <p className="text-xs text-[#22D3EE]">{entry.hostname || "No domain"}</p>
                {entry.userEmail ? <p className="mt-1 text-xs text-[#b7c2d4]">{entry.userEmail}</p> : null}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <ScoreBadge entry={entry} />
                  {entry.status === "completed" ? <span className="badge badge-works">Completed</span> : null}
                </div>
                <p className="mt-3 text-xs leading-5 text-[#b7c2d4]">{policyLine(entry)}</p>
                <div className="mt-4 flex flex-col gap-2">
                  <button
                    className="btn btn-primary"
                    type="button"
                    onClick={() => openReport(entry)}
                  >
                    View Full Report
                  </button>
                  <button className="btn btn-ghost" type="button" onClick={() => void inspect(entry)}>
                    {openId === entry.id ? "Hide details" : "Inspect JSON / Details"}
                  </button>
                </div>
              </article>
            ))}
          </section>
        </>
      )}

      {detail ? (
        <section className="card p-5" id="scan-log-details">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.16em] text-[#22D3EE]">Scan details</p>
              <h2 className="mt-1 text-xl font-semibold">{detail.targetUrl || detail.id}</h2>
            </div>
            <button className="btn btn-ghost" type="button" onClick={() => void copyDetail()}>
              {copied ? "Copied" : "Copy JSON"}
            </button>
          </div>
          <div className="mt-4 space-y-3">
            <ResultCard
              {...explainOverall(
                detail.score ?? 0,
                detail.status === "error"
                  ? detail.errorMessage || "This scan could not finish."
                  : `This scan finished with a readiness score of ${detail.score ?? 0}/100.`,
              )}
              details={
                <div className="space-y-1">
                  <p>Target: {detail.targetUrl}</p>
                  <p>Duration: {detail.durationMs} ms</p>
                  <p>{policyLine(detail)}</p>
                </div>
              }
            />
            {(detail.result?.auditDepth?.pillars ?? []).map((pillar) => (
              <ResultCard
                key={pillar.id}
                {...explainPillar(pillar)}
                details={<p>Recorded status: {pillar.status}</p>}
              />
            ))}
            <details className="result-log">
              <summary>Open log & technical details</summary>
              <pre className="mt-3 max-h-[480px] overflow-auto whitespace-pre-wrap break-all text-xs leading-5 text-[#d5deea]">
                {JSON.stringify(detail.result ?? detail, null, 2)}
              </pre>
            </details>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function LogRow({
  entry,
  open,
  onOpen,
  onInspect,
}: {
  entry: ScanLogEntry;
  open: boolean;
  onOpen: () => void;
  onInspect: () => void;
}) {
  return (
    <tr className="border-t border-white/10 align-top">
      <td className="py-3 pr-4 text-[#b7c2d4]">{formatTime(entry.createdAt)}</td>
      <td className="py-3 pr-4">
        <p className="break-all font-medium">{entry.targetUrl || "Unknown URL"}</p>
        <p className="text-xs text-[#22D3EE]">{entry.hostname || "No domain"}</p>
        {entry.userEmail ? <p className="text-xs text-[#b7c2d4]">{entry.userEmail}</p> : null}
      </td>
      <td className="py-3 pr-4">
        <ScoreBadge entry={entry} />
      </td>
      <td className="py-3 pr-4 text-xs leading-5 text-[#d5deea]">{policyLine(entry)}</td>
      <td className="py-3">
        <div className="flex flex-col gap-2">
          <button
            className="btn btn-primary px-3 py-2 text-xs"
            type="button"
            onClick={onOpen}
          >
            View Full Report
          </button>
          <button className="btn btn-ghost px-3 py-2 text-xs" type="button" onClick={onInspect}>
            {open ? "Hide details" : "Inspect JSON / Details"}
          </button>
        </div>
      </td>
    </tr>
  );
}

function ScoreBadge({ entry }: { entry: ScanLogEntry }) {
  if (entry.status === "error" || entry.score == null) {
    return <span className="badge badge-blocked">Error</span>;
  }
  const tone = entry.score >= 75 ? "badge-works" : entry.score >= 50 ? "badge-partial" : "badge-blocked";
  return (
    <span className={`badge ${tone}`}>
      {entry.score} · {entry.grade}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs uppercase tracking-[0.14em] text-[#22D3EE]">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
    </div>
  );
}

function policyLine(entry: ScanLogEntry): string {
  return `Search ${entry.policies.search ?? "—"} · Training ${entry.policies.training ?? "—"} · Agents ${entry.policies.agents ?? "—"}`;
}

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function teaserFromLog(entry: ScanLogEntry): TeaserScan {
  return {
    id: entry.id,
    url: entry.result?.url || entry.targetUrl,
    createdAt: entry.createdAt,
    latencyMs: entry.result?.latencyMs ?? entry.durationMs,
    status: entry.status === "error" ? "error" : "ok",
    error: entry.errorMessage,
    overallScore: entry.score ?? 0,
    subScores: entry.result?.subScores ?? { access: 0, readability: 0, metadata: 0, discovery: 0, policy: 0 },
    highlights: entry.result?.highlights ?? [],
    agents: (entry.result?.agents ?? []).map((agent) => ({
      id: agent.id,
      name: agent.name,
      status: agent.status,
      summary: agent.summary,
    })),
    cloudflare: entry.result?.cloudflare,
    locked: true,
  };
}
