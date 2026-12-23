"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { cacheScan } from "@/lib/scan-cache";
import { readStoredReportLang, readStoredReportMode } from "@/lib/report-mode";
import { scanPath } from "@/lib/scan-path";
import { buildScanLogEntry, type ScanLogEntry } from "@/lib/scan-log";
import { saveLocalScanLog } from "@/lib/scan-log-client";
import { SCAN_FETCH_INIT } from "@/lib/scan-view-load";
import type { ScanRecord, TeaserScan } from "@/lib/types";

export function ScanForm() {
  const router = useRouter();
  const [url, setUrl] = useState("https://example.com");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/scan", {
        ...SCAN_FETCH_INIT,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await response.json()) as (TeaserScan | (ScanRecord & { locked: false })) & {
        id?: string;
        error?: string;
        scanToken?: string;
        log?: ScanLogEntry;
      };
      if (data.log) saveLocalScanLog(data.log);
      if (!response.ok || !data.id || !data.scanToken) {
        if (!data.log) {
          saveLocalScanLog(
            buildScanLogEntry({
              targetUrl: url,
              status: "error",
              errorMessage: data.error || "Scan failed.",
              durationMs: 0,
            }),
          );
        }
        throw new Error(data.error || "Scan failed.");
      }
      cacheScan({
        id: data.id,
        scanToken: data.scanToken,
        teaser: {
          id: data.id,
          url: data.url,
          createdAt: data.createdAt,
          latencyMs: data.latencyMs,
          status: data.status,
          error: data.error,
          errorDetails: data.errorDetails ?? null,
          diagnosticsPreview: "diagnosticsPreview" in data ? data.diagnosticsPreview ?? null : null,
          overallScore: data.overallScore,
          subScores: data.subScores,
          highlights: data.highlights,
          agents: data.agents.map((agent) => ({
            id: agent.id,
            name: agent.name,
            status: agent.status,
            summary: agent.summary,
          })),
          cloudflare: data.cloudflare,
          actionability: data.actionability ?? null,
          journey: data.journey ?? null,
          locked: true,
        },
        full: data.locked === false ? data : undefined,
      });
      router.push(
        scanPath(data.id, data.url || url, {
          mode: readStoredReportMode(),
          lang: readStoredReportLang(),
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card p-4 sm:p-5">
      <label htmlFor="url" className="mb-2 block text-sm text-[#b7c2d4]">
        Public website URL
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          id="url"
          className="input"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://your-site.com"
          autoComplete="url"
          required
        />
        <button className="btn btn-primary min-w-32" disabled={pending} type="submit">
          {pending ? "Scanning…" : "Scan"}
        </button>
      </div>
      {error ? <p className="mt-3 text-sm text-[#fb7185]">{error}</p> : null}
      <p className="mt-3 text-xs text-[#b7c2d4]">
        Free initial scan. No login required. We fetch public HTTP signals only and block private networks.
      </p>
    </form>
  );
}
