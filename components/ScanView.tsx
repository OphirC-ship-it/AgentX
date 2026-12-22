"use client";

import Image from "next/image";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ScanForm } from "@/components/ScanForm";
import { CloudflarePolicyReport } from "@/components/CloudflareReport";
import { DeepDiagnosticsReport } from "@/components/DeepDiagnosticsReport";
import { DiagnosticsPreviewCard } from "@/components/DiagnosticsPreviewCard";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import { E2EPanel } from "@/components/E2EPanel";
import { ScoreGauge, StatusBadge } from "@/components/ScoreGauge";
import { cacheFullScan, cacheScan, readCachedScan } from "@/lib/scan-cache";
import { readLocalScanLog } from "@/lib/scan-log-client";
import { formatScanError } from "@/lib/scan-error";
import { scanPath } from "@/lib/scan-path";
import type { ActionabilitySignals, AgentReport, ObservedHttp, ScanErrorDetails, ScanRecord, SubScores, TeaserScan } from "@/lib/types";

type ScanPayload = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false });

export function ScanView({ id }: { id: string }) {
  const { status, googleOAuthConfigured, demoAuthEnabled } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlParam = searchParams.get("url");
  const [scan, setScan] = useState<ScanPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadScan() {
      setExpired(false);
      const cached = readCachedScan(id);
      const logged = readLocalScanLog(id);
      const token = cached?.scanToken || logged?.scanToken || undefined;
      if (!cached && logged?.scanToken) {
        cacheScan({
          id,
          scanToken: logged.scanToken,
          teaser: {
            id,
            url: logged.targetUrl,
            createdAt: logged.createdAt,
            latencyMs: logged.durationMs,
            status: logged.status === "error" ? "error" : "ok",
            error: logged.errorMessage,
            diagnosticsPreview: logged.result?.diagnostics
              ? {
                  hasIssues: (logged.result.diagnostics.deepDiagnostics?.length ?? 0) > 0,
                  tlsHealthy: logged.result.diagnostics.tlsPool
                    ? logged.result.diagnostics.tlsPool.brokenIps === 0
                    : null,
                  warnings: [],
                }
              : null,
            overallScore: logged.score ?? 0,
            subScores: logged.result?.subScores ?? { access: 0, readability: 0, metadata: 0, discovery: 0, policy: 0 },
            highlights: logged.result?.highlights ?? [],
            agents: (logged.result?.agents ?? []).map((agent) => ({
              id: agent.id,
              name: agent.name,
              status: agent.status,
              summary: agent.summary,
            })),
            cloudflare: logged.result?.cloudflare,
            locked: true,
          },
        });
      }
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
        if (response.status === 404 && !token && urlParam) {
          if (!cancelled) setRecovering(true);
          const rescanned = await fetch("/api/scan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: urlParam }),
          });
          const fresh = (await rescanned.json()) as TeaserScan & {
            id?: string;
            scanToken?: string;
            error?: string;
          };
          if (!rescanned.ok || !fresh.id || !fresh.scanToken) {
            throw new Error(fresh.error || "Could not refresh this scan.");
          }
          cacheScan({
            id: fresh.id,
            scanToken: fresh.scanToken,
            teaser: { ...fresh, locked: true },
          });
          let payload: ScanPayload = { ...fresh, locked: true };
          if (status === "authenticated") {
            const unlocked = await fetch(`/api/scan/${fresh.id}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ scanToken: fresh.scanToken }),
            });
            if (unlocked.ok) payload = (await unlocked.json()) as ScanPayload;
          }
          if (!cancelled) {
            setScan(payload);
            setError(null);
            setRecovering(false);
            router.replace(scanPath(fresh.id, fresh.url || urlParam));
          }
          return;
        }
        if (response.status === 404 && !token && !urlParam) {
          if (!cancelled) {
            setExpired(true);
            setError(null);
          }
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
  }, [id, status, urlParam, router]);

  if (expired) {
    return (
      <div className="space-y-5">
        <section className="card p-6">
          <h1 className="text-2xl font-semibold">This scan link expired after a server restart</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#b7c2d4]">
            The original result is no longer on this server. Scan the site again to get a fresh report.
          </p>
        </section>
        <ScanForm />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-4 py-10 text-center">
        <Image
          src="/brand/cavemen-campfire.png"
          alt=""
          width={934}
          height={764}
          className="brand-melt h-24 w-auto opacity-80"
          unoptimized
        />
        <p className="text-[#fb7185]">{error}</p>
      </div>
    );
  }
  if (!scan) {
    return (
      <div className="flex flex-col items-center gap-4 py-10 text-center">
        <Image
          src="/brand/cavemen-campfire.png"
          alt=""
          width={934}
          height={764}
          className="brand-melt h-28 w-auto opacity-90"
          unoptimized
        />
        <p className="text-[#b7c2d4]">{recovering ? "Refreshing this scan…" : "Loading scan…"}</p>
      </div>
    );
  }

  const locked = scan.locked;
  const agents = scan.agents;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex items-start gap-3 sm:gap-4">
          <Image
            src="/brand/cavemen-campfire.png"
            alt=""
            width={934}
            height={764}
            className="brand-melt h-14 w-auto shrink-0 sm:h-16"
            unoptimized
          />
          <div>
            <p className="text-sm uppercase tracking-[0.16em] text-[#f58220]">Scan result</p>
            <p className="mt-1 text-xs text-[#29d4e8]">McCann Digital · The Agent & The Caveman</p>
            <h1 className="mt-2 text-3xl font-semibold leading-tight">
              <BreakableUrl url={scan.url} />
            </h1>
            <p className="mt-2 text-sm text-[#b7c2d4]">
              Completed in {scan.latencyMs} ms · {new Date(scan.createdAt).toLocaleString()}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          {!locked ? <DownloadPdfButton scan={scan as ScanRecord} /> : null}
          <Link href="/" className="btn btn-ghost">
            Scan another URL
          </Link>
        </div>
      </div>

      {locked && scan.diagnosticsPreview?.hasIssues ? (
        <DiagnosticsPreviewCard
          preview={scan.diagnosticsPreview}
          scanId={scan.id}
          scanUrl={scan.url}
          googleOAuthConfigured={googleOAuthConfigured}
          demoAuthEnabled={demoAuthEnabled}
        />
      ) : null}

      {scan.status === "error" ? (
        <>
          <ScanErrorCard
            url={scan.url}
            details={scan.errorDetails ?? formatScanError(scan.error || "Scan failed.", scan.url)}
          />
          {!locked ? <DeepDiagnosticsReport diagnostics={(scan as ScanRecord).diagnostics} /> : null}
        </>
      ) : (
        <>
          <section className="card grid gap-6 p-6 md:grid-cols-[180px_1fr] md:items-center">
            <ScoreGauge score={scan.overallScore} label="AgentX Readiness Score" />
            <div>
              <h2 className="text-xl font-semibold">How open and agent-friendly this site is</h2>
              <ul className="mt-4 space-y-2 text-sm leading-6 text-[#d5deea]">
                {scan.highlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <SubScoreGrid scores={scan.subScores} />
            </div>
          </section>

          <MethodologyCard />
          {!locked ? <DeepDiagnosticsReport diagnostics={(scan as ScanRecord).diagnostics} /> : null}
          <ActionabilityCard actionability={scan.actionability ?? (!locked ? (scan as ScanRecord).signals?.html?.actionability : null)} />

          {scan.cloudflare ? <CloudflarePolicyReport report={scan.cloudflare} locked={locked} /> : null}

          <section className="card p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">Main AI agents</h2>
              {locked ? <span className="text-sm text-[#b7c2d4]">High-level indications</span> : null}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {agents.map((agent) => (
                <article key={agent.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-semibold">{agent.name}</h3>
                    <StatusBadge status={agent.status} />
                  </div>
                  <p className="mt-2 text-sm leading-6 text-[#b7c2d4]">{agent.summary}</p>
                  <ProbeFacts declaredPolicy={agent.declaredPolicy} observedHttp={agent.observedHttp} enforcementGap={agent.enforcementGap} />
                </article>
              ))}
            </div>
          </section>

          {locked ? (
            <section className="card p-6">
              <h2 className="text-xl font-semibold">Unlock the full per-agent report</h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#b7c2d4]">
                Sign in with Google to see exact robots.txt rules, WAF evidence, JavaScript-shell findings,
                deep TLS/DNS root-cause analysis, the downloadable PDF report, fix recommendations, and the E2E agent flow tester.
              </p>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
                <GoogleSignInButton returnTo={scanPath(scan.id, scan.url)} configured={googleOAuthConfigured} />
                {demoAuthEnabled ? (
                  <Link href={`/sign-in?returnTo=${encodeURIComponent(scanPath(scan.id, scan.url))}`} className="btn btn-ghost">
                    Demo Sign-In
                  </Link>
                ) : null}
              </div>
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

function ScanErrorCard({ url, details }: { url: string; details: ScanErrorDetails }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  async function tryWww() {
    if (!details.wwwUrl) return;
    setPending(true);
    setRetryError(null);
    try {
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: details.wwwUrl }),
      });
      const data = (await response.json()) as TeaserScan & { id?: string; scanToken?: string; error?: string };
      if (!response.ok || !data.id || !data.scanToken) {
        throw new Error(data.error || "Could not scan the www address.");
      }
      cacheScan({
        id: data.id,
        scanToken: data.scanToken,
        teaser: { ...data, locked: true },
      });
      router.push(scanPath(data.id, data.url || details.wwwUrl));
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : "Could not scan the www address.");
      setPending(false);
    }
  }

  return (
    <section className="card p-6">
      <p className="text-sm uppercase tracking-[0.16em] text-[#f58220]">Scan error</p>
      <h2 className="mt-2 text-2xl font-semibold text-white">{details.headline}</h2>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-[#d5deea]">{plain(details.explanation)}</p>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-[#b7c2d4]">
        <span className="font-semibold text-white">What to fix: </span>
        {plain(details.recommendation)}
      </p>
      {details.wwwUrl ? (
        <button className="btn btn-primary mt-5" type="button" disabled={pending} onClick={() => void tryWww()}>
          {pending ? "Scanning…" : `Try ${details.wwwUrl}`}
        </button>
      ) : null}
      {retryError ? <p className="mt-3 text-sm text-[#fb7185]">{retryError}</p> : null}
      <details className="mt-5 rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-[#b7c2d4]">
        <summary className="cursor-pointer text-[#d5deea]">Technical details</summary>
        <p className="mt-2 break-all font-mono text-xs leading-5">{details.technical}</p>
        <p className="mt-2 break-all text-xs">Scanned URL: {url}</p>
      </details>
    </section>
  );
}

function plain(value: string): string {
  return value.replaceAll("`", "");
}

function MethodologyCard() {
  return (
    <section className="card p-6">
      <h2 className="text-xl font-semibold">Methodology & Scope</h2>
      <ul className="mt-4 space-y-2 text-sm leading-6 text-[#d5deea]">
        <li>The score is a weighted heuristic: Search & User-Agent Access 35%, Server-Rendered Readability 30%, Machine-Readable Metadata 25%, Policy Clarity & Edge Hygiene 10%.</li>
        <li>Optional agent protocols such as llms.txt, /.well-known/search, MCP, and OpenAPI are shown separately and do not reduce the core score.</li>
        <li>Blocking AI training crawlers is treated as a valid policy, not a readiness failure.</li>
        <li>Live tests come from AgentX servers: the homepage fetch, robots.txt, Content-Signal, X-Robots-Tag, static HTML and metadata, and User-Agent probes for GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-User, PerplexityBot, and Google-Extended.</li>
        <li>This scan cannot verify AI-vendor IP allowlists or cryptographic Web Bot Auth signatures used by Cloudflare Personal Agents.</li>
      </ul>
    </section>
  );
}

function ActionabilityCard({ actionability }: { actionability?: ActionabilitySignals | null }) {
  if (!actionability) return null;
  return (
    <section className="card p-6">
      <h2 className="text-xl font-semibold">Actionability & Lead Capture</h2>
      <p className="mt-3 text-sm leading-6 text-[#d5deea]">{actionability.summary}</p>
      <div className="mt-4 grid gap-3 text-sm text-[#b7c2d4] sm:grid-cols-3">
        <p>Forms: {actionability.formCount}</p>
        <p>Input fields: {actionability.inputCount}</p>
        <p>Submit controls: {actionability.submitCount}</p>
        <p>Email links: {actionability.mailto.length ? actionability.mailto.join(", ") : "none"}</p>
        <p>Phone links: {actionability.tel.length ? actionability.tel.join(", ") : "none"}</p>
      </div>
    </section>
  );
}

function ProbeFacts({
  declaredPolicy,
  observedHttp,
  enforcementGap,
}: {
  declaredPolicy?: string;
  observedHttp?: ObservedHttp | null;
  enforcementGap?: boolean;
}) {
  if (!declaredPolicy && !observedHttp) return null;
  return (
    <div className="mt-3 grid gap-2 text-xs text-[#d5deea] sm:grid-cols-2">
      <p>
        <span className="text-[#b7c2d4]">Declared Policy: </span>
        {declaredPolicy || "Unspecified"}
      </p>
      <p>
        <span className="text-[#b7c2d4]">Live HTTP Probe: </span>
        {observedHttp
          ? `HTTP ${observedHttp.status}${observedHttp.challenge ? " · challenge" : ""}${observedHttp.matchesBaseline ? " · matches baseline" : ""}`
          : "not probed"}
      </p>
      {enforcementGap ? (
        <p className="sm:col-span-2 text-[#f58220]">
          Declared blocked in robots.txt, but server returned HTTP 200 to this User-Agent — declarative only, not enforced at edge/WAF.
        </p>
      ) : null}
    </div>
  );
}

function BreakableUrl({ url }: { url: string }) {
  const parts = url.split(/(?<=\/)/);
  return (
    <>
      {parts.map((part, index) => (
        <span key={`${part}-${index}`}>
          {part}
          <wbr />
        </span>
      ))}
    </>
  );
}

function SubScoreGrid({ scores }: { scores: SubScores }) {
  const items = [
    ["Search & user access · 35%", scores.access],
    ["Readability · 30%", scores.readability],
    ["Metadata · 25%", scores.metadata],
    ["Policy clarity · 10%", scores.policy],
    ["Optional protocols", scores.discovery],
  ] as const;
  return (
    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-xl border border-white/10 bg-black/20 p-3">
          <p className="text-xs text-[#b7c2d4]">{label}</p>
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
          <div className="mt-4 grid gap-3 text-sm text-[#d5deea] md:grid-cols-2">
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
              <p className="text-sm text-[#b7c2d4]">{agent.vendor}</p>
            </div>
            <StatusBadge status={agent.status} />
          </div>
          {agent.blockedAt ? (
            <p className="mt-3 text-sm text-[#fb7185]">Blocked at: {agent.blockedAt}</p>
          ) : null}
          <ProbeFacts declaredPolicy={agent.declaredPolicy} observedHttp={agent.observedHttp} enforcementGap={agent.enforcementGap} />
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <h4 className="text-sm font-semibold text-[#34d399]">What works</h4>
              <ul className="mt-2 space-y-1 text-sm text-[#d5deea]">
                {agent.works.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-[#fb7185]">What fails</h4>
              <ul className="mt-2 space-y-1 text-sm text-[#d5deea]">
                {agent.fails.length ? agent.fails.map((item) => <li key={item}>{item}</li>) : <li>No hard failures recorded.</li>}
              </ul>
            </div>
          </div>
          <div className="mt-4">
            <h4 className="text-sm font-semibold text-[#29d4e8]">Recommended fixes</h4>
            <ul className="mt-2 space-y-1 text-sm text-[#d5deea]">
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
