"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { CloudflarePolicyReport } from "@/components/CloudflareReport";
import { E2EPanel } from "@/components/E2EPanel";
import { ScoreGauge, StatusBadge } from "@/components/ScoreGauge";
import { cacheFullScan, readCachedScan } from "@/lib/scan-cache";
import type { AgentReport, ScanRecord, SubScores, TeaserScan } from "@/lib/types";

type ScanPayload = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false });

export function ScanView({ id }: { id: string }) {
  const { status } = useSession();
  const [scan, setScan] = useState<ScanPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadScan() {
      const cached = readCachedScan(id);
      const token = cached?.scanToken;
      let response = await fetch(`/api/scan/${id}`);
      if (!response.ok && token) {
        response = await fetch(`/api/scan/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scanToken: token }),
        });
      } else if (response.ok && status === "authenticated" && token) {
        const current = (await response.clone().json()) as ScanPayload;
        if (current.locked) {
          response = await fetch(`/api/scan/${id}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ scanToken: token }),
          });
        }
      }
      const data = (await response.json()) as ScanPayload & { error?: string };
      if (!response.ok) {
        if (cached?.full && status === "authenticated") {
          if (!cancelled) setScan(cached.full);
          return;
        }
        if (cached?.teaser) {
          if (!cancelled) setScan(cached.teaser);
          return;
        }
        throw new Error(data.error || "Could not load scan.");
      }
      if (!cancelled) {
        setScan(data);
        setError(null);
        if (data.locked === false) {
          cacheFullScan(id, data);
        }
      }
    }

    loadScan().catch((err: unknown) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : "Could not load scan.");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [id, status]);

  if (error) {
    return <p className="text-[#fb7185]">{error}</p>;
  }
  if (!scan) {
    return <p className="text-[#93a0b5]">Loading scan…</p>;
  }

  const locked = scan.locked;
  const agents = scan.agents;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm uppercase tracking-[0.16em] text-[#3ee0b2]">Scan result</p>
          <h1 className="mt-2 break-all text-3xl font-semibold">{scan.url}</h1>
          <p className="mt-2 text-sm text-[#93a0b5]">
            Completed in {scan.latencyMs} ms · {new Date(scan.createdAt).toLocaleString()}
          </p>
        </div>
        <Link href="/" className="btn btn-ghost">
          Scan another URL
        </Link>
      </div>

      {scan.status === "error" ? (
        <div className="card p-6 text-[#fb7185]">{scan.error}</div>
      ) : (
        <>
          <section className="card grid gap-6 p-6 md:grid-cols-[180px_1fr] md:items-center">
            <ScoreGauge score={scan.overallScore} label="AgentX Readiness Score" />
            <div>
              <h2 className="text-xl font-semibold">How open and agent-friendly this site is</h2>
              <ul className="mt-4 space-y-2 text-sm leading-6 text-[#c5d0e0]">
                {scan.highlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <SubScoreGrid scores={scan.subScores} />
            </div>
          </section>

          {scan.cloudflare ? <CloudflarePolicyReport report={scan.cloudflare} locked={locked} /> : null}

          <section className="card p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">Main AI agents</h2>
              {locked ? <span className="text-sm text-[#93a0b5]">High-level indications</span> : null}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {agents.map((agent) => (
                <article key={agent.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-semibold">{agent.name}</h3>
                    <StatusBadge status={agent.status} />
                  </div>
                  <p className="mt-2 text-sm leading-6 text-[#93a0b5]">{agent.summary}</p>
                </article>
              ))}
            </div>
          </section>

          {locked ? (
            <section className="card p-6">
              <h2 className="text-xl font-semibold">Unlock the full per-agent report</h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#93a0b5]">
                Sign in with Google to see exact robots.txt rules, WAF evidence, JavaScript-shell findings,
                fix recommendations, and the E2E agent flow tester.
              </p>
              <Link href={`/sign-in?callbackUrl=/scan/${scan.id}`} className="btn btn-primary mt-5">
                Sign in to unlock
              </Link>
            </section>
          ) : (
            <>
              <FullReport agents={(scan as ScanRecord).agents} signals={(scan as ScanRecord).signals} />
              <E2EPanel scanId={scan.id} url={scan.url} />
            </>
          )}
        </>
      )}
    </div>
  );
}

function SubScoreGrid({ scores }: { scores: SubScores }) {
  const items = [
    ["Access", scores.access],
    ["Readability", scores.readability],
    ["Metadata", scores.metadata],
    ["Discovery", scores.discovery],
    ["Policy", scores.policy],
  ] as const;
  return (
    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-xl border border-white/10 bg-black/20 p-3">
          <p className="text-xs text-[#93a0b5]">{label}</p>
          <p className="mt-1 text-lg font-semibold">{value}</p>
        </div>
      ))}
    </div>
  );
}

function FullReport({
  agents,
  signals,
}: {
  agents: AgentReport[];
  signals: ScanRecord["signals"];
}) {
  return (
    <section className="space-y-4">
      <div className="card p-6">
        <h2 className="text-xl font-semibold">Full compatibility report</h2>
        {signals ? (
          <div className="mt-4 grid gap-3 text-sm text-[#c5d0e0] md:grid-cols-2">
            <p>Final URL: {signals.http.finalUrl}</p>
            <p>HTTP status: {signals.http.status}</p>
            <p>X-Robots-Tag: {signals.http.xRobotsTag || "none"}</p>
            <p>Content-Signal: {signals.http.contentSignal || signals.cloudflare?.contentSignal.raw || "none"}</p>
            <p>robots.txt: {signals.robots.present ? "present" : "missing"}</p>
            <p>llms.txt: {signals.llms.llmsTxt.present ? "present" : "missing"}</p>
            <p>sitemap: {signals.discovery.sitemap.present ? "present" : "missing"}</p>
            <p>/.well-known/search: {signals.discovery.searchForAgents?.present ? "present" : "missing"}</p>
            <p>Cloudflare edge: {signals.cloudflare?.detected ? "detected" : "not detected"}</p>
            <p>Bot Preference Sync: {signals.cloudflare?.botPreferenceSync.detected ? "managed block detected" : "not detected"}</p>
            <p>JS shell: {signals.html?.jsShell ? "yes" : "no"}</p>
          </div>
        ) : null}
      </div>
      {agents.map((agent) => (
        <article key={agent.id} className="card p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold">{agent.name}</h3>
              <p className="text-sm text-[#93a0b5]">{agent.vendor}</p>
            </div>
            <StatusBadge status={agent.status} />
          </div>
          {agent.blockedAt ? (
            <p className="mt-3 text-sm text-[#fb7185]">Blocked at: {agent.blockedAt}</p>
          ) : null}
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <h4 className="text-sm font-semibold text-[#34d399]">What works</h4>
              <ul className="mt-2 space-y-1 text-sm text-[#c5d0e0]">
                {agent.works.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-[#fb7185]">What fails</h4>
              <ul className="mt-2 space-y-1 text-sm text-[#c5d0e0]">
                {agent.fails.length ? agent.fails.map((item) => <li key={item}>{item}</li>) : <li>No hard failures recorded.</li>}
              </ul>
            </div>
          </div>
          <div className="mt-4">
            <h4 className="text-sm font-semibold text-[#7dd3fc]">Recommended fixes</h4>
            <ul className="mt-2 space-y-1 text-sm text-[#c5d0e0]">
              {agent.recommendations.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </article>
      ))}
    </section>
  );
}
