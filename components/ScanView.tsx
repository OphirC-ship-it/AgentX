"use client";

import Image from "next/image";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ScanForm } from "@/components/ScanForm";
import { DeepDiagnosticsReport } from "@/components/DeepDiagnosticsReport";
import { ResultCard } from "@/components/ResultCard";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import { ExecutiveReport } from "@/components/ExecutiveReport";
import { hostnameOf } from "@/lib/audit-report";
import { cacheScan, readCachedScan } from "@/lib/scan-cache";
import { readLocalScanLog } from "@/lib/scan-log-client";
import { formatScanError } from "@/lib/scan-error";
import { scanPath } from "@/lib/scan-path";
import { loadScanForView, SCAN_FETCH_INIT, type ScanPayload } from "@/lib/scan-view-load";
import type { ScanErrorDetails, ScanRecord, TeaserScan } from "@/lib/types";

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
      if (status === "loading") return;
      setExpired(false);
      const cached = readCachedScan(id);
      const logged = readLocalScanLog(id);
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
      const result = await loadScanForView({
        id,
        authenticated: status === "authenticated",
        urlParam,
        cached: readCachedScan(id),
        loggedToken: logged?.scanToken,
        loggedUrl: logged?.targetUrl,
      });
      if (cancelled) return;
      setRecovering(false);
      if (result.type === "expired") {
        setExpired(true);
        setError(null);
        return;
      }
      if (result.type === "error") {
        throw new Error(result.message);
      }
      setScan(result.payload);
      setError(null);
      if (result.type === "recovered") {
        router.replace(scanPath(result.id, result.url));
      }
    }

    loadScan().catch((err: unknown) => {
      if (!cancelled) {
        setRecovering(false);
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

  return (
    <div className="space-y-6">
      <div className="flex min-w-0 flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex min-w-0 items-start gap-3 sm:gap-4">
          <Image
            src="/brand/cavemen-campfire.png"
            alt=""
            width={934}
            height={764}
            className="brand-melt h-14 w-auto shrink-0 sm:h-16"
            unoptimized
          />
          <div className="min-w-0">
            <p className="text-sm uppercase tracking-[0.16em] text-[#22D3EE]">AgentX // AI readiness report</p>
            <p className="mt-1 text-xs text-[#94A3B8]">McCann Digital · The Agent & The Caveman</p>
            <h1 className="mt-2 max-w-full break-words text-3xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere]">
              {hostnameOf(scan.url)}
            </h1>
          </div>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          {!locked && scan.status === "error" ? <DownloadPdfButton scan={scan as ScanRecord} /> : null}
          <Link href="/" className="btn btn-ghost">
            Scan another URL
          </Link>
        </div>
      </div>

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
          <ExecutiveReport scan={scan} />
          {locked ? (
            <section className="glass-panel p-6">
              <h2 className="text-xl font-semibold tracking-tight">Unlock the IT evidence pack</h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#b7c2d4]">
                Sign in to download the executive PDF and open the technical appendix.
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
          ) : null}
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
        ...SCAN_FETCH_INIT,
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
      <ResultCard
        title={details.headline}
        tested="We tried to open the public site and read the homepage."
        expected="The site should answer and show a readable public page."
        why="If the homepage cannot be opened, assistants and customers never reach the business."
        found={plain(details.explanation)}
        score={24}
        details={
          <div className="space-y-2">
            <p className="break-all font-mono text-xs leading-5">{details.technical}</p>
            <p className="break-all text-xs">Scanned URL: {url}</p>
            <p>
              <span className="font-semibold text-white">What to fix: </span>
              {plain(details.recommendation)}
            </p>
          </div>
        }
      />
      {details.wwwUrl ? (
        <button className="btn btn-primary mt-5" type="button" disabled={pending} onClick={() => void tryWww()}>
          {pending ? "Scanning…" : `Try ${details.wwwUrl}`}
        </button>
      ) : null}
      {retryError ? <p className="mt-3 text-sm text-[#fb7185]">{retryError}</p> : null}
    </section>
  );
}

function plain(value: string): string {
  return value.replaceAll("`", "");
}

